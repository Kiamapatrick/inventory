const Invoice = require('../models/Invoice');
const Item = require('../models/Item');
const Customer = require('../models/Customer');
const User = require('../models/User');

class AnalyticsService {
  async cohortAnalysis(options = {}) {
    const { period = 'month', metric = 'customers', startDate, endDate } = options;
    
    const matchStage = { status: { $ne: 'cancelled' } };
    if (startDate || endDate) {
      matchStage.createdAt = {};
      if (startDate) matchStage.createdAt.$gte = new Date(startDate);
      if (endDate) matchStage.createdAt.$lte = new Date(endDate);
    }

    let dateFormat;
    switch (period) {
      case 'week': dateFormat = '%Y-W%U'; break;
      case 'month': dateFormat = '%Y-%m'; break;
      case 'quarter': dateFormat = '%Y-Q%q'; break;
      default: dateFormat = '%Y-%m';
    }

    if (metric === 'customers') {
      const cohorts = await Invoice.aggregate([
        { $match: matchStage },
        { $lookup: {
          from: 'users',
          localField: 'createdBy',
          foreignField: '_id',
          as: 'user'
        }},
        { $unwind: '$user' },
        { $group: {
          _id: {
            cohort: { $dateToString: { format: dateFormat, date: '$user.createdAt' } },
            period: { $dateToString: { format: dateFormat, date: '$createdAt' } }
          },
          customers: { $addToSet: '$createdBy' },
          revenue: { $sum: '$totalAmount' },
          orders: { $sum: 1 }
        }},
        { $project: {
          cohort: '$_id.cohort',
          period: '$_id.period',
          customerCount: { $size: '$customers' },
          revenue: 1,
          orders: 1
        }},
        { $sort: { cohort: 1, period: 1 } }
      ]);

      return this.formatCohortMatrix(cohorts, 'customers');
    } else if (metric === 'revenue') {
      const cohorts = await Invoice.aggregate([
        { $match: matchStage },
        { $group: {
          _id: {
            cohort: { $dateToString: { format: dateFormat, date: '$createdAt' } },
            period: { $dateToString: { format: dateFormat, date: '$createdAt' } }
          },
          revenue: { $sum: '$totalAmount' },
          orders: { $sum: 1 }
        }},
        { $project: {
          cohort: '$_id.cohort',
          period: '$_id.period',
          revenue: 1,
          orders: 1
        }},
        { $sort: { cohort: 1, period: 1 } }
      ]);

      return this.formatCohortMatrix(cohorts, 'revenue');
    }

    return { error: 'Invalid metric' };
  }

  formatCohortMatrix(data, metric) {
    const cohorts = [...new Set(data.map(d => d.cohort))].sort();
    const periods = [...new Set(data.map(d => d.period))].sort();
    
    const matrix = {};
    cohorts.forEach(cohort => {
      matrix[cohort] = {};
      periods.forEach(period => {
        const found = data.find(d => d.cohort === cohort && d.period === period);
        matrix[cohort][period] = found ? (metric === 'customers' ? found.customerCount : found.revenue) : 0;
      });
    });

    const retention = {};
    cohorts.forEach((cohort, i) => {
      const cohortData = data.filter(d => d.cohort === cohort).sort((a, b) => a.period.localeCompare(b.period));
      if (cohortData.length > 1) {
        const initial = metric === 'customers' ? cohortData[0].customerCount : cohortData[0].revenue;
        retention[cohort] = cohortData.map((d, idx) => ({
          period: d.period,
          value: metric === 'customers' ? d.customerCount : d.revenue,
          retentionRate: initial > 0 ? (metric === 'customers' ? d.customerCount / initial : d.revenue / initial) : 0
        }));
      }
    });

    return { cohorts, periods, matrix, retention };
  }

  async abcAnalysis(options = {}) {
    const { locationId, periodDays = 90, metric = 'revenue' } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate },
      status: { $ne: 'cancelled' }
    };
    if (locationId) matchStage.locationId = locationId;

    const itemMetrics = await Invoice.aggregate([
      { $match: matchStage },
      { $unwind: '$items' },
      { $group: {
        _id: { name: '$items.name', size: '$items.size', sku: '$items.sku' },
        totalRevenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } },
        totalQuantity: { $sum: '$items.quantity' },
        avgPrice: { $avg: '$items.unitPrice' },
        orderCount: { $sum: 1 }
      }},
      { $sort: { totalRevenue: -1 } }
    ]);

    const totalRevenue = itemMetrics.reduce((sum, item) => sum + item.totalRevenue, 0);
    const totalQuantity = itemMetrics.reduce((sum, item) => sum + item.totalQuantity, 0);

    let cumulativeRevenue = 0;
    let cumulativeQuantity = 0;
    
    const classified = itemMetrics.map((item, index) => {
      cumulativeRevenue += item.totalRevenue;
      cumulativeQuantity += item.totalQuantity;
      
      const revenuePct = (cumulativeRevenue / totalRevenue) * 100;
      const quantityPct = (cumulativeQuantity / totalQuantity) * 100;
      
      let category;
      if (revenuePct <= 80) category = 'A';
      else if (revenuePct <= 95) category = 'B';
      else category = 'C';

      return {
        rank: index + 1,
        name: item._id.name,
        size: item._id.size,
        sku: item._id.sku,
        totalRevenue: item.totalRevenue,
        totalQuantity: item.totalQuantity,
        avgPrice: item.avgPrice,
        orderCount: item.orderCount,
        revenueContribution: ((item.totalRevenue / totalRevenue) * 100).toFixed(2),
        cumulativeRevenuePct: revenuePct.toFixed(2),
        cumulativeQuantityPct: quantityPct.toFixed(2),
        category,
        abcMetric: metric === 'revenue' ? 'revenue' : 'quantity'
      };
    });

    const summary = {
      A: classified.filter(i => i.category === 'A').length,
      B: classified.filter(i => i.category === 'B').length,
      C: classified.filter(i => i.category === 'C').length,
      totalItems: classified.length,
      totalRevenue,
      totalQuantity
    };

    return { items: classified, summary, metric };
  }

  async marginAnalysis(options = {}) {
    const { locationId, periodDays = 90, groupBy = 'item' } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate },
      status: { $ne: 'cancelled' }
    };
    if (locationId) matchStage.locationId = locationId;

    const pipeline = [
      { $match: matchStage },
      { $unwind: '$items' },
      { $lookup: {
        from: 'items',
        let: { name: '$items.name', size: '$items.size' },
        pipeline: [
          { $match: { $expr: { $and: [
            { $eq: ['$name', '$$name'] },
            { $eq: ['$size', '$$size'] }
          ]}}},
          { $limit: 1 }
        ],
        as: 'itemData'
      }},
      { $unwind: { path: '$itemData', preserveNullAndEmptyArrays: true } },
      { $project: {
        name: '$items.name',
        size: '$items.size',
        sku: '$items.sku',
        quantity: '$items.quantity',
        sellingPrice: '$items.unitPrice',
        costPrice: '$itemData.price',
        vatAmount: '$items.vatAmount',
        revenue: { $multiply: ['$items.quantity', '$items.unitPrice'] },
        cost: { $multiply: ['$items.quantity', '$itemData.price'] }
      }},
      { $match: { costPrice: { $exists: true, $ne: null, $gt: 0 } } }
    ];

    if (groupBy === 'item') {
      pipeline.push({
        $group: {
          _id: { name: '$name', size: '$size', sku: '$sku' },
          totalRevenue: { $sum: '$revenue' },
          totalCost: { $sum: '$cost' },
          totalQuantity: { $sum: '$quantity' },
          avgSellingPrice: { $avg: '$sellingPrice' },
          avgCostPrice: { $avg: '$costPrice' }
        }
      });
    } else if (groupBy === 'category') {
      pipeline.push({
        $group: {
          _id: '$name',
          totalRevenue: { $sum: '$revenue' },
          totalCost: { $sum: '$cost' },
          totalQuantity: { $sum: '$quantity' }
        }
      });
    }

    pipeline.push({
      $project: {
        name: '$_id.name',
        size: '$_id.size',
        sku: '$_id.sku',
        totalRevenue: 1,
        totalCost: 1,
        totalQuantity: 1,
        grossProfit: { $subtract: ['$totalRevenue', '$totalCost'] },
        marginPct: { 
          $cond: [
            { $gt: ['$totalRevenue', 0] },
            { $multiply: [{ $divide: [{ $subtract: ['$totalRevenue', '$totalCost'] }, '$totalRevenue'] }, 100] },
            0
          ]
        },
        markupPct: {
          $cond: [
            { $gt: ['$totalCost', 0] },
            { $multiply: [{ $divide: [{ $subtract: ['$totalRevenue', '$totalCost'] }, '$totalCost'] }, 100] },
            0
          ]
        },
        avgSellingPrice: 1,
        avgCostPrice: 1
      }
    });

    pipeline.push({ $sort: { marginPct: -1 } });

    const results = await Invoice.aggregate(pipeline);

    const totalRevenue = results.reduce((sum, r) => sum + r.totalRevenue, 0);
    const totalCost = results.reduce((sum, r) => sum + r.totalCost, 0);
    const totalProfit = totalRevenue - totalCost;
    const overallMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    return {
      periodDays,
      groupBy,
      overall: {
        totalRevenue,
        totalCost,
        totalProfit,
        marginPct: overallMargin.toFixed(2),
        markupPct: totalCost > 0 ? ((totalProfit / totalCost) * 100).toFixed(2) : 0
      },
      items: results.map(r => ({
        ...r,
        marginPct: r.marginPct.toFixed(2),
        markupPct: r.markupPct.toFixed(2),
        grossProfit: r.grossProfit.toFixed(2)
      }))
    };
  }

  async customerAnalytics(options = {}) {
    const { periodDays = 90, locationId } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate },
      status: { $ne: 'cancelled' }
    };
    if (locationId) matchStage.locationId = locationId;

    const customerStats = await Invoice.aggregate([
      { $match: matchStage },
      { $group: {
        _id: '$customerId',
        orderCount: { $sum: 1 },
        totalRevenue: { $sum: '$totalAmount' },
        avgOrderValue: { $avg: '$totalAmount' },
        firstOrder: { $min: '$createdAt' },
        lastOrder: { $max: '$createdAt' },
        paymentModes: { $push: '$timsStatus' }
      }},
      { $lookup: {
        from: 'customers',
        localField: '_id',
        foreignField: '_id',
        as: 'customer'
      }},
      { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
      { $project: {
        name: '$customer.name',
        phone: '$customer.phone',
        type: '$customer.type',
        orderCount: 1,
        totalRevenue: 1,
        avgOrderValue: 1,
        firstOrder: 1,
        lastOrder: 1,
        daysSinceLastOrder: { 
          $divide: [{ $subtract: [new Date(), '$lastOrder'] }, 1000 * 60 * 60 * 24] 
        },
        creditSales: { 
          $size: { $filter: { input: '$paymentModes', cond: { $eq: ['$$this', 'pending'] } } } 
        },
        cashSales: { 
          $size: { $filter: { input: '$paymentModes', cond: { $ne: ['$$this', 'pending'] } } } 
        }
      }},
      { $sort: { totalRevenue: -1 } }
    ]);

    const totalCustomers = customerStats.length;
    const activeCustomers = customerStats.filter(c => c.daysSinceLastOrder <= 30).length;
    const totalRevenue = customerStats.reduce((s, c) => s + c.totalRevenue, 0);

    const segments = {
      champions: customerStats.filter(c => c.orderCount >= 5 && c.totalRevenue >= totalRevenue * 0.1).length,
      loyal: customerStats.filter(c => c.orderCount >= 3 && c.daysSinceLastOrder <= 60).length,
      atRisk: customerStats.filter(c => c.daysSinceLastOrder > 60 && c.daysSinceLastOrder <= 90).length,
      lost: customerStats.filter(c => c.daysSinceLastOrder > 90).length,
      new: customerStats.filter(c => c.daysSinceLastOrder <= 30 && c.orderCount === 1).length
    };

    return {
      periodDays,
      summary: {
        totalCustomers,
        activeCustomers,
        totalRevenue,
        avgRevenuePerCustomer: totalCustomers > 0 ? totalRevenue / totalCustomers : 0
      },
      segments,
      topCustomers: customerStats.slice(0, 20),
      allCustomers: customerStats
    };
  }

  async salesTrends(options = {}) {
    const { periodDays = 90, groupBy = 'day', locationId } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate },
      status: { $ne: 'cancelled' }
    };
    if (locationId) matchStage.locationId = locationId;

    let dateFormat;
    switch (groupBy) {
      case 'week': dateFormat = '%Y-W%U'; break;
      case 'month': dateFormat = '%Y-%m'; break;
      default: dateFormat = '%Y-%m-%d';
    }

    const trends = await Invoice.aggregate([
      { $match: matchStage },
      { $group: {
        _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
        orders: { $sum: 1 },
        revenue: { $sum: '$totalAmount' },
        items: { $sum: { $size: '$items' } },
        cashRevenue: { 
          $sum: { $cond: [{ $ne: ['$timsStatus', 'pending'] }, '$totalAmount', 0] } 
        },
        creditRevenue: { 
          $sum: { $cond: [{ $eq: ['$timsStatus', 'pending'] }, '$totalAmount', 0] } 
        }
      }},
      { $sort: { _id: 1 } },
      { $project: {
        period: '$_id',
        orders: 1,
        revenue: 1,
        items: 1,
        cashRevenue: 1,
        creditRevenue: 1,
        avgOrderValue: { $divide: ['$revenue', '$orders'] }
      }}
    ]);

    return { periodDays, groupBy, trends };
  }

  async topProducts(options = {}) {
    const { periodDays = 90, limit = 20, locationId, metric = 'revenue' } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate },
      status: { $ne: 'cancelled' }
    };
    if (locationId) matchStage.locationId = locationId;

    const sortField = metric === 'quantity' ? 'totalQuantity' : 'totalRevenue';

    const products = await Invoice.aggregate([
      { $match: matchStage },
      { $unwind: '$items' },
      { $group: {
        _id: { name: '$items.name', size: '$items.size', sku: '$items.sku' },
        totalRevenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } },
        totalQuantity: { $sum: '$items.quantity' },
        avgPrice: { $avg: '$items.unitPrice' },
        orderCount: { $sum: 1 }
      }},
      { $sort: { [sortField]: -1 } },
      { $limit: limit },
      { $project: {
        name: '$_id.name',
        size: '$_id.size',
        sku: '$_id.sku',
        totalRevenue: 1,
        totalQuantity: 1,
        avgPrice: 1,
        orderCount: 1
      }}
    ]);

    return { periodDays, metric, products };
  }

  async staffPerformance(options = {}) {
    const { periodDays = 30, locationId } = options;
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);

    const matchStage = { 
      createdAt: { $gte: startDate }
    };
    if (locationId) matchStage.locationId = locationId;

    const performance = await Invoice.aggregate([
      { $match: matchStage },
      { $group: {
        _id: '$createdBy',
        invoices: { $sum: 1 },
        revenue: { $sum: '$totalAmount' },
        items: { $sum: { $size: '$items' } },
        avgInvoiceValue: { $avg: '$totalAmount' }
      }},
      { $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user'
      }},
      { $unwind: '$user' },
      { $project: {
        name: '$user.username',
        role: '$user.role',
        invoices: 1,
        revenue: 1,
        items: 1,
        avgInvoiceValue: 1
      }},
      { $sort: { revenue: -1 } }
    ]);

    return { periodDays, performance };
  }
}

module.exports = new AnalyticsService();