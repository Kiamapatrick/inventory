const voiceCommand = require('../services/voiceCommand');
const smartAlerts = require('../services/smartAlerts');
const forecasting = require('../services/forecasting');
const analytics = require('../services/analytics');

exports.processVoiceCommand = async (req, res) => {
  try {
    const { text } = req.body;
    
    if (!text) {
      return res.status(400).json({ msg: 'Voice command text required' });
    }

    const result = await voiceCommand.processCommand(text, req.user.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getVoiceCommands = async (req, res) => {
  try {
    const commands = voiceCommand.getCommandList();
    res.json({ commands });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSmartAlertsReport = async (req, res) => {
  try {
    const report = await smartAlerts.getStockHealthReport();
    res.json(report);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.triggerSmartAlertsCheck = async (req, res) => {
  try {
    await smartAlerts.checkAllAlerts();
    res.json({ msg: 'Smart alerts check completed' });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getDemandForecast = async (req, res) => {
  try {
    const { itemName, size } = req.params;
    const { daysAhead = 30, method = 'moving_average', windowDays = 30, seasonality = false } = req.query;
    
    if (!itemName || !size) {
      return res.status(400).json({ msg: 'Item name and size required' });
    }

    const forecast = await forecasting.forecastDemand(itemName, size, {
      daysAhead: parseInt(daysAhead),
      method,
      windowDays: parseInt(windowDays),
      seasonality: seasonality === 'true'
    });

    res.json(forecast);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getReorderRecommendations = async (req, res) => {
  try {
    const { locationId, threshold = 10, leadTimeDays = 7, serviceLevel = 0.95 } = req.query;
    
    const recommendations = await forecasting.getReorderRecommendations({
      locationId,
      threshold: parseInt(threshold),
      leadTimeDays: parseInt(leadTimeDays),
      serviceLevel: parseFloat(serviceLevel)
    });

    res.json({ recommendations });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCohortAnalysis = async (req, res) => {
  try {
    const { period = 'month', metric = 'customers', startDate, endDate } = req.query;
    
    const result = await analytics.cohortAnalysis({ period, metric, startDate, endDate });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getABCAnalysis = async (req, res) => {
  try {
    const { locationId, periodDays = 90, metric = 'revenue' } = req.query;
    
    const result = await analytics.abcAnalysis({
      locationId,
      periodDays: parseInt(periodDays),
      metric
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getMarginAnalysis = async (req, res) => {
  try {
    const { locationId, periodDays = 90, groupBy = 'item' } = req.query;
    
    const result = await analytics.marginAnalysis({
      locationId,
      periodDays: parseInt(periodDays),
      groupBy
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCustomerAnalytics = async (req, res) => {
  try {
    const { periodDays = 90, locationId } = req.query;
    
    const result = await analytics.customerAnalytics({
      periodDays: parseInt(periodDays),
      locationId
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSalesTrends = async (req, res) => {
  try {
    const { periodDays = 90, groupBy = 'day', locationId } = req.query;
    
    const result = await analytics.salesTrends({
      periodDays: parseInt(periodDays),
      groupBy,
      locationId
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getTopProducts = async (req, res) => {
  try {
    const { periodDays = 90, limit = 20, locationId, metric = 'revenue' } = req.query;
    
    const result = await analytics.topProducts({
      periodDays: parseInt(periodDays),
      limit: parseInt(limit),
      locationId,
      metric
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getStaffPerformance = async (req, res) => {
  try {
    const { periodDays = 30, locationId } = req.query;
    
    const result = await analytics.staffPerformance({
      periodDays: parseInt(periodDays),
      locationId
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getDashboardAnalytics = async (req, res) => {
  try {
    const { periodDays = 30, locationId } = req.query;
    
    const [
      cohortData,
      abcData,
      marginData,
      customerData,
      trendsData,
      topProductsData,
      staffData
    ] = await Promise.all([
      analytics.cohortAnalysis({ period: 'month', metric: 'revenue' }),
      analytics.abcAnalysis({ locationId, periodDays: parseInt(periodDays) }),
      analytics.marginAnalysis({ locationId, periodDays: parseInt(periodDays) }),
      analytics.customerAnalytics({ periodDays: parseInt(periodDays), locationId }),
      analytics.salesTrends({ periodDays: parseInt(periodDays), groupBy: 'day', locationId }),
      analytics.topProducts({ periodDays: parseInt(periodDays), limit: 10, locationId }),
      analytics.staffPerformance({ periodDays: parseInt(periodDays), locationId })
    ]);

    res.json({
      cohort: cohortData,
      abc: abcData,
      margin: marginData,
      customers: customerData,
      trends: trendsData,
      topProducts: topProductsData,
      staff: staffData
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};