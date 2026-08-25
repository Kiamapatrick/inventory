const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  initializePayment,
  verifyPayment,
  paystackWebhook,
  getPaymentHistory
} = require('../controllers/paymentController');

router.post('/initialize', auth, initializePayment);
router.get('/verify/:reference', auth, verifyPayment);
router.get('/history', auth, getPaymentHistory);
router.post('/webhook', express.raw({ type: 'application/json' }), paystackWebhook);

module.exports = router;