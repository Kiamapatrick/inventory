const Invoice = require('../models/Invoice');
const Item = require('../models/Item');

class ForecastingService {
  constructor() {
    this.cache = new Map();
    this.cacheExpiry = 30 * 60 * 1000;
  }

  async forecastDemand(itemName, size, options = {}) {
    const {
      daysAhead = 30,
      method = 'moving_average',
      windowDays = 30,
      seasonality = false
    } = options;

    const cacheKey = `${itemName}|${size}|${daysAhead}|${method}|${windowDays}`;
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      if (Date.now() - cached.timestamp < this.cacheExpiry) {
        return cached.data;
      }
    }

    const windowStart = new Date();
    windowStart.setDate(windowStart.getDate() - windowDays);

    const sales = await Invoice.aggregate([
      { $match: {
        createdAt: { $gte: windowStart },
        status: { $ne: 'cancelled' }
      }},
      { $unwind: '$items' },
      { $match: {
        'items.name': itemName,
        'items.size': size
      }},
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        quantity: { $sum: '$items.quantity' },
        revenue: { $sum: { $multiply: ['$items.quantity', '$items.unitPrice'] } }
      }},
      { $sort: { _id: 1 } }
    ]);

    if (!sales.length) {
      return { itemName, size, forecast: [], message: 'No historical data available' };
    }

    const dailyData = this.fillMissingDays(sales, windowDays);
    let forecast;

    switch (method) {
      case 'moving_average':
        forecast = this.movingAverageForecast(dailyData, daysAhead, 7);
        break;
      case 'weighted_moving_average':
        forecast = this.weightedMovingAverageForecast(dailyData, daysAhead, 7);
        break;
      case 'exponential_smoothing':
        forecast = this.exponentialSmoothingForecast(dailyData, daysAhead, 0.3);
        break;
      case 'linear_trend':
        forecast = this.linearTrendForecast(dailyData, daysAhead);
        break;
      default:
        forecast = this.movingAverageForecast(dailyData, daysAhead, 7);
    }

    if (seasonality && dailyData.length >= 14) {
      forecast = this.applySeasonality(forecast, dailyData);
    }

    const result = {
      itemName,
      size,
      method,
      windowDays,
      daysAhead,
      historical: dailyData.slice(-30),
      forecast,
      summary: {
        avgDailyDemand: dailyData.reduce((sum, d) => sum + d.quantity, 0) / dailyData.length,
        totalForecastDemand: forecast.reduce((sum, d) => sum + d.quantity, 0),
        peakDay: forecast.reduce((max, d) => d.quantity > max.quantity ? d : max, { quantity: 0 }).quantity,
        confidence: this.calculateConfidence(dailyData, forecast)
      }
    };

    this.cache.set(cacheKey, { data: result, timestamp: Date.now() });
    return result;
  }

  fillMissingDays(sales, windowDays) {
    const map = new Map();
    sales.forEach(s => map.set(s._id, s));

    const result = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = windowDays - 1; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      if (map.has(dateStr)) {
        result.push({ date: dateStr, quantity: map.get(dateStr).quantity, revenue: map.get(dateStr).revenue });
      } else {
        result.push({ date: dateStr, quantity: 0, revenue: 0 });
      }
    }
    return result;
  }

  movingAverageForecast(data, daysAhead, window = 7) {
    const forecast = [];
    const values = data.map(d => d.quantity);
    
    for (let i = 0; i < daysAhead; i++) {
      const start = Math.max(0, values.length - window + i);
      const end = values.length + i;
      const windowValues = values.slice(start, end);
      
      const avg = windowValues.length > 0 
        ? windowValues.reduce((a, b) => a + b, 0) / windowValues.length 
        : 0;

      const forecastDate = new Date(data[data.length - 1].date);
      forecastDate.setDate(forecastDate.getDate() + i + 1);
      
      forecast.push({
        date: forecastDate.toISOString().split('T')[0],
        quantity: Math.round(avg),
        method: 'moving_average',
        confidence: this.calculateWindowConfidence(windowValues)
      });
    }
    return forecast;
  }

  weightedMovingAverageForecast(data, daysAhead, window = 7) {
    const forecast = [];
    const values = data.map(d => d.quantity);
    const weights = Array.from({ length: window }, (_, i) => i + 1);
    const weightSum = weights.reduce((a, b) => a + b, 0);

    for (let i = 0; i < daysAhead; i++) {
      const start = Math.max(0, values.length - window + i);
      const end = values.length + i;
      const windowValues = values.slice(start, end);
      
      let weightedSum = 0;
      let weightTotal = 0;
      
      for (let j = 0; j < windowValues.length; j++) {
        const weightIdx = Math.min(j, weights.length - 1);
        weightedSum += windowValues[j] * weights[weightIdx];
        weightTotal += weights[weightIdx];
      }
      
      const forecast = weightTotal > 0 ? weightedSum / weightTotal : 0;
      
      const forecastDate = new Date(data[data.length - 1].date);
      forecastDate.setDate(forecastDate.getDate() + i + 1);
      
      forecast.push({
        date: forecastDate.toISOString().split('T')[0],
        quantity: Math.round(forecast),
        method: 'weighted_moving_average',
        confidence: this.calculateWindowConfidence(windowValues)
      });
    }
    return forecast;
  }

  exponentialSmoothingForecast(data, daysAhead, alpha = 0.3) {
    const forecast = [];
    const values = data.map(d => d.quantity);
    
    let level = values[0] || 0;
    for (let i = 1; i < values.length; i++) {
      level = alpha * values[i] + (1 - alpha) * level;
    }

    for (let i = 0; i < daysAhead; i++) {
      const forecastDate = new Date(data[data.length - 1].date);
      forecastDate.setDate(forecastDate.getDate() + i + 1);
      
      forecast.push({
        date: forecastDate.toISOString().split('T')[0],
        quantity: Math.round(level),
        method: 'exponential_smoothing',
        confidence: Math.max(0.5, 1 - i * 0.02)
      });
    }
    return forecast;
  }

  linearTrendForecast(data, daysAhead) {
    const forecast = [];
    const values = data.map((d, i) => ({ x: i, y: d.quantity }));
    
    const n = values.length;
    const sumX = values.reduce((s, v) => s + v.x, 0);
    const sumY = values.reduce((s, v) => s + v.y, 0);
    const sumXY = values.reduce((s, v) => s + v.x * v.y, 0);
    const sumX2 = values.reduce((s, v) => s + v.x * v.x, 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;

    for (let i = 0; i < daysAhead; i++) {
      const x = n + i;
      const y = Math.max(0, slope * x + intercept);
      
      const forecastDate = new Date(data[data.length - 1].date);
      forecastDate.setDate(forecastDate.getDate() + i + 1);
      
      forecast.push({
        date: forecastDate.toISOString().split('T')[0],
        quantity: Math.round(y),
        method: 'linear_trend',
        confidence: Math.max(0.3, 1 - i * 0.03)
      });
    }
    return forecast;
  }

  applySeasonality(forecast, historical) {
    const weeklyPattern = this.calculateWeeklyPattern(historical);
    
    return forecast.map((day, i) => {
      const dayOfWeek = new Date(day.date).getDay();
      const seasonalFactor = weeklyPattern[dayOfWeek] || 1;
      return {
        ...day,
        quantity: Math.round(day.quantity * seasonalFactor),
        seasonalFactor
      };
    });
  }

  calculateWeeklyPattern(data) {
    const weekly = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    
    data.forEach(d => {
      const dow = new Date(d.date).getDay();
      weekly[dow].push(d.quantity);
    });

    const overallAvg = data.reduce((s, d) => s + d.quantity, 0) / data.length;
    const pattern = {};
    
    for (let i = 0; i < 7; i++) {
      const avg = weekly[i].length > 0 
        ? weekly[i].reduce((a, b) => a + b, 0) / weekly[i].length 
        : overallAvg;
      pattern[i] = overallAvg > 0 ? avg / overallAvg : 1;
    }
    return pattern;
  }

  calculateConfidence(historical, forecast) {
    if (historical.length < 7) return 'low';
    
    const recent = historical.slice(-7);
    const variance = this.calculateVariance(recent.map(d => d.quantity));
    const mean = recent.reduce((s, d) => s + d.quantity, 0) / recent.length;
    const cv = mean > 0 ? variance / mean : 1;
    
    if (cv < 0.3) return 'high';
    if (cv < 0.6) return 'medium';
    return 'low';
  }

  calculateWindowConfidence(values) {
    if (values.length < 3) return 0.5;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = this.calculateVariance(values);
    const cv = mean > 0 ? variance / mean : 1;
    return Math.max(0.3, 1 - cv);
  }

  calculateVariance(values) {
    if (values.length === 0) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return values.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / values.length;
  }

  async getReorderRecommendations(options = {}) {
    const { 
      locationId, 
      threshold = 10,
      leadTimeDays = 7,
      serviceLevel = 0.95
    } = options;

    const filter = { status: 'in_stock' };
    if (locationId) filter.location = locationId;

    const items = await Item.find(filter).lean();
    const grouped = {};
    
    items.forEach(item => {
      const key = `${item.name}|${item.size}`;
      if (!grouped[key]) grouped[key] = { name: item.name, size: item.size, count: 0, price: item.price, sku: item.sku };
      grouped[key].count++;
    });

    const recommendations = [];
    
    for (const item of Object.values(grouped)) {
      const forecast = await this.forecastDemand(item.name, item.size, { 
        daysAhead: leadTimeDays,
        method: 'weighted_moving_average'
      });

      const demandDuringLeadTime = forecast.summary.totalForecastDemand;
      const safetyStock = this.calculateSafetyStock(forecast, serviceLevel);
      const reorderPoint = Math.ceil(demandDuringLeadTime + safetyStock);
      
      if (item.count <= reorderPoint || item.count <= threshold) {
        const suggestedQty = Math.max(reorderPoint * 2 - item.count, threshold * 2);
        
        recommendations.push({
          ...item,
          currentStock: item.count,
          reorderPoint,
          safetyStock,
          suggestedQty,
          forecastDemand: demandDuringLeadTime,
          urgency: item.count <= Math.ceil(reorderPoint * 0.5) ? 'critical' : 
                  item.count <= reorderPoint ? 'high' : 'medium',
          estimatedCost: suggestedQty * item.price
        });
      }
    }

    recommendations.sort((a, b) => {
      const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    });

    return recommendations;
  }

  calculateSafetyStock(forecast, serviceLevel) {
    const zScores = { 0.90: 1.28, 0.95: 1.65, 0.99: 2.33 };
    const z = zScores[serviceLevel] || 1.65;
    
    const quantities = forecast.forecast.map(f => f.quantity);
    if (quantities.length < 2) return 0;
    
    const mean = quantities.reduce((a, b) => a + b, 0) / quantities.length;
    const variance = quantities.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / quantities.length;
    const stdDev = Math.sqrt(variance);
    
    return Math.ceil(z * stdDev * Math.sqrt(forecast.forecast.length));
  }

  clearCache() {
    this.cache.clear();
  }
}

module.exports = new ForecastingService();