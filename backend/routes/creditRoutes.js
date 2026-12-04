const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  recordCreditSale,
  recordPayment,
  recordAdjustment,
  getCreditTransactions,
  triggerReminder
} = require('../controllers/creditController');

router.post('/sale', auth, recordCreditSale);
router.post('/payment', auth, recordPayment);
router.post('/adjustment', auth, requireRole('owner'), recordAdjustment);
router.get('/transactions', auth, getCreditTransactions);
router.post('/reminder/trigger', auth, requireRole('owner'), triggerReminder);

module.exports = router;