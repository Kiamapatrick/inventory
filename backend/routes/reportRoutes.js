const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  getZReport,
  getVatReturn,
  getTimsAuditLog,
  getReceivablesReport,
  getSalesSummary
} = require('../controllers/reportController');

router.get('/z-report', auth, requireRole('owner'), getZReport);
router.get('/vat-return', auth, requireRole('owner'), getVatReturn);
router.get('/tims-audit', auth, requireRole('owner'), getTimsAuditLog);
router.get('/receivables', auth, requireRole('owner'), getReceivablesReport);
router.get('/sales-summary', auth, requireRole('owner'), getSalesSummary);

module.exports = router;