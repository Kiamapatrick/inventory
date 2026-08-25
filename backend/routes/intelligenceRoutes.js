const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  processVoiceCommand,
  getVoiceCommands,
  getSmartAlertsReport,
  triggerSmartAlertsCheck,
  getDemandForecast,
  getReorderRecommendations,
  getCohortAnalysis,
  getABCAnalysis,
  getMarginAnalysis,
  getCustomerAnalytics,
  getSalesTrends,
  getTopProducts,
  getStaffPerformance,
  getDashboardAnalytics
} = require('../controllers/intelligenceController');

router.post('/voice', auth, processVoiceCommand);
router.get('/voice/commands', auth, getVoiceCommands);

router.get('/alerts/stock-health', auth, getSmartAlertsReport);
router.post('/alerts/check', auth, triggerSmartAlertsCheck);

router.get('/forecast/:itemName/:size', auth, getDemandForecast);
router.get('/reorder-recommendations', auth, getReorderRecommendations);

router.get('/analytics/cohort', auth, getCohortAnalysis);
router.get('/analytics/abc', auth, getABCAnalysis);
router.get('/analytics/margin', auth, getMarginAnalysis);
router.get('/analytics/customers', auth, getCustomerAnalytics);
router.get('/analytics/trends', auth, getSalesTrends);
router.get('/analytics/top-products', auth, getTopProducts);
router.get('/analytics/staff', auth, getStaffPerformance);
router.get('/analytics/dashboard', auth, getDashboardAnalytics);

module.exports = router;