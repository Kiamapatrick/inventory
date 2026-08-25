const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  getZReport,
  getVatReturn,
  getTimsAuditLog,
  getReceivablesReport,
  getSalesSummary
} = require('../controllers/reportController');

router.get('/z-report', auth, getZReport);
router.get('/vat-return', auth, getVatReturn);
router.get('/tims-audit', auth, getTimsAuditLog);
router.get('/receivables', auth, getReceivablesReport);
router.get('/sales-summary', auth, getSalesSummary);

module.exports = router;