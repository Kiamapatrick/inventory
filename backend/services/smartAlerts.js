const Item = require('../models/Item');
const Invoice = require('../models/Invoice');
const whatsapp = require('./whatsapp');
const reminders = require('./reminders');

class SmartAlertService {
  constructor() {
    this.job = null;
    this.velocityCache = new Map();
    this.velocityWindowDays = 30;
    this.checkIntervalHours = 6;
  }

  start() {
    if (this.job) return;
    
    this.job = require('node-cron').schedule(`0 */${this.checkIntervalHours} * * *`, async () => {
      console.log('Running smart stock alerts check...');
      await this.checkAllAlerts();
    }, {
      scheduled: true,
      timezone: process.env.REMINDER_TIMEZONE || 'Africa/Nairobi'
    });

    console.log(`Smart alerts scheduler started (every ${this.checkIntervalHours}h)`);
  }

  stop() {
    if (this.job) {
      this.job.stop();
      this.job = null;
      console.log('Smart alerts scheduler stopped');
    }
  }

  async checkAllAlerts() {
    try {
      await this.updateVelocityCache();
      
      const alerts = [];
      
      const items = await Item.aggregate([
        { $match: { status: 'in_stock' } },
        { $group: { 
          _id: { name: '$name', size: '$size' }, 
          count: { $sum: 1 },
          price: { $first: '$price' },
          sku: { $first: '$sku' }
        }},
        { $match: { count: { $gt: 0 } } }
      ]);

      for (const item of items) {
        const alert = await this.evaluateItemAlert(item);
        if (alert) alerts.push(alert);
      }

      for (const alert of alerts) {
        await this.sendAlert(alert);
      }

      console.log(`Smart alerts: ${alerts.length} alerts triggered`);
    } catch (err) {
      console.error('Smart alerts error:', err);
    }
  }

  async updateVelocityCache() {
    const windowStart = new Date();
    windowStart.setDate(windowStart.getDate() - this.velocityWindowDays);

    const sales = await Invoice.aggregate([
      { $match: { 
        createdAt: { $gte: windowStart },
        status: { $ne: 'cancelled' }
      }},
      { $unwind: '$items' },
      { $group: {
        _id: { name: '$items.name', size: '$items.size' },
        totalSold: { $sum: '$items.quantity' },
        avgDaily: { $avg: '$items.quantity' },
        daysWithSales: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } } }
      }}
    ]);

    this.velocityCache.clear();
    for (const sale of sales) {
      const key = `${sale._id.name}|${sale._id.size}`;
      const daysActive = sale.daysWithSales.length;
      const velocity = daysActive > 0 ? sale.totalSold / daysActive : 0;
      
      this.velocityCache.set(key, {
        totalSold: sale.totalSold,
        avgDaily: velocity,
        daysActive,
        projectedDepletionDays: velocity > 0 ? Math.ceil(velocity * this.velocityWindowDays) : null
      });
    }
  }

  async evaluateItemAlert(item) {
    const key = `${item._id.name}|${item._id.size}`;
    const velocity = this.velocityCache.get(key);
    const currentStock = item.count;
    const price = item.price;

    const defaultThreshold = parseInt(process.env.DEFAULT_LOW_STOCK_THRESHOLD) || 10;
    
    let threshold = defaultThreshold;
    let alertType = 'low_stock';
    let urgency = 'normal';
    let message = '';
    let projectedDays = null;

    if (velocity && velocity.avgDaily > 0) {
      projectedDays = Math.ceil(currentStock / velocity.avgDaily);
      
      if (projectedDays <= 3) {
        threshold = Math.max(currentStock + 5, defaultThreshold);
        alertType = 'critical_velocity';
        urgency = 'critical';
        message = `CRITICAL: ${item._id.name} (${item._id.size}) will run out in ~${projectedDays} days (velocity: ${velocity.avgDaily.toFixed(1)}/day)`;
      } else if (projectedDays <= 7) {
        alertType = 'high_velocity';
        urgency = 'high';
        message = `HIGH: ${item._id.name} (${item._id.size}) will run out in ~${projectedDays} days (velocity: ${velocity.avgDaily.toFixed(1)}/day)`;
      } else if (projectedDays <= 14) {
        alertType = 'medium_velocity';
        urgency = 'medium';
        message = `MEDIUM: ${item._id.name} (${item._id.size}) will run out in ~${projectedDays} days (velocity: ${velocity.avgDaily.toFixed(1)}/day)`;
      } else if (currentStock <= defaultThreshold) {
        alertType = 'low_stock';
        urgency = 'low';
        message = `LOW STOCK: ${item._id.name} (${item._id.size}) has ${currentStock} units remaining`;
      } else {
        return null;
      }
    } else if (currentStock <= defaultThreshold) {
      alertType = 'low_stock';
      urgency = 'low';
      message = `LOW STOCK: ${item._id.name} (${item._id.size}) has ${currentStock} units remaining (no velocity data)`;
    } else {
      return null;
    }

    const existingAlert = await reminders.PaymentReminder.findOne({
      type: `stock_${alertType}`,
      status: { $in: ['pending', 'sent', 'delivered'] },
      scheduledFor: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
    }).sort({ scheduledFor: -1 });

    if (existingAlert) return null;

    return {
      type: `stock_${alertType}`,
      itemName: item._id.name,
      size: item._id.size,
      sku: item.sku,
      currentStock,
      threshold,
      velocity: velocity?.avgDaily || 0,
      projectedDays,
      urgency,
      message,
      estimatedValue: currentStock * price
    };
  }

  async sendAlert(alert) {
    const users = await require('../models/User').find({ role: 'owner' }).select('phone').lean();
    
    for (const user of users) {
      if (!user.phone) continue;

      try {
        const templateData = {
          type: 'body',
          parameters: [
            { type: 'text', text: alert.itemName },
            { type: 'text', text: alert.size },
            { type: 'text', text: alert.currentStock.toString() },
            { type: 'text', text: alert.projectedDays ? `${alert.projectedDays} days` : 'N/A' },
            { type: 'text', text: alert.velocity.toFixed(1) }
          ]
        };

        const templateName = this.getTemplateForUrgency(alert.urgency);
        await whatsapp.sendTemplateMessage(user.phone, templateName, 'en', [templateData]);
      } catch (err) {
        console.error('Failed to send stock alert:', err);
      }
    }

    await reminders.PaymentReminder.create({
      type: `stock_${alert.type.replace('stock_', '')}`,
      status: 'sent',
      sentAt: new Date(),
      scheduledFor: new Date()
    });
  }

  getTemplateForUrgency(urgency) {
    const templates = {
      critical: 'stock_alert_critical',
      high: 'stock_alert_high',
      medium: 'stock_alert_medium',
      low: 'stock_alert_low'
    };
    return templates[urgency] || 'stock_alert_low';
  }

  async getStockHealthReport() {
    const items = await Item.aggregate([
      { $match: { status: 'in_stock' } },
      { $group: { 
        _id: { name: '$name', size: '$size' }, 
        count: { $sum: 1 },
        price: { $first: '$price' },
        sku: { $first: '$sku' }
      }},
      { $match: { count: { $gt: 0 } } }
    ]);

    const defaultThreshold = parseInt(process.env.DEFAULT_LOW_STOCK_THRESHOLD) || 10;
    const report = {
      totalItems: items.length,
      healthy: 0,
      lowStock: 0,
      critical: 0,
      noVelocityData: 0,
      totalValue: 0,
      alerts: []
    };

    for (const item of items) {
      const key = `${item._id.name}|${item._id.size}`;
      const velocity = this.velocityCache.get(key);
      const currentStock = item.count;
      const value = currentStock * item.price;
      report.totalValue += value;

      if (velocity && velocity.avgDaily > 0) {
        const projectedDays = Math.ceil(currentStock / velocity.avgDaily);
        if (projectedDays <= 3) {
          report.critical++;
          report.alerts.push({ ...item._id, currentStock, projectedDays, velocity: velocity.avgDaily, urgency: 'critical' });
        } else if (projectedDays <= 7) {
          report.lowStock++;
          report.alerts.push({ ...item._id, currentStock, projectedDays, velocity: velocity.avgDaily, urgency: 'high' });
        } else if (projectedDays <= 14) {
          report.lowStock++;
          report.alerts.push({ ...item._id, currentStock, projectedDays, velocity: velocity.avgDaily, urgency: 'medium' });
        } else if (currentStock <= defaultThreshold) {
          report.lowStock++;
          report.alerts.push({ ...item._id, currentStock, projectedDays: null, velocity: velocity.avgDaily, urgency: 'low' });
        } else {
          report.healthy++;
        }
      } else {
        if (currentStock <= defaultThreshold) {
          report.lowStock++;
          report.noVelocityData++;
          report.alerts.push({ ...item._id, currentStock, projectedDays: null, velocity: 0, urgency: 'low' });
        } else {
          report.healthy++;
          report.noVelocityData++;
        }
      }
    }

    report.alerts.sort((a, b) => (b.projectedDays || 999) - (a.projectedDays || 999));
    return report;
  }
}

module.exports = new SmartAlertService();