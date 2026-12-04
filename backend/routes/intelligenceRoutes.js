const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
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
router.post('/alerts/check', auth, requireRole('owner'), triggerSmartAlertsCheck);

router.get('/forecast/:itemName/:size', auth, getDemandForecast);
router.get('/reorder-recommendations', auth, getReorderRecommendations);

router.get('/analytics/cohort', auth, requireRole('owner'), getCohortAnalysis);
router.get('/analytics/abc', auth, requireRole('owner'), getABCAnalysis);
router.get('/analytics/margin', auth, requireRole('owner'), getMarginAnalysis);
router.get('/analytics/customers', auth, requireRole('owner'), getCustomerAnalytics);
router.get('/analytics/trends', auth, requireRole('owner'), getSalesTrends);
router.get('/analytics/top-products', auth, requireRole('owner'), getTopProducts);
router.get('/analytics/staff', auth, requireRole('owner'), getStaffPerformance);
router.get('/analytics/dashboard', auth, requireRole('owner'), getDashboardAnalytics);

module.exports = router;