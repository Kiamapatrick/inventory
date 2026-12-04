const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  initializePayment,
  verifyPayment,
  getPaymentHistory
} = require('../controllers/paymentController');

router.post('/initialize', auth, initializePayment);
router.get('/verify/:reference', auth, verifyPayment);
router.get('/history', auth, getPaymentHistory);

module.exports = router;