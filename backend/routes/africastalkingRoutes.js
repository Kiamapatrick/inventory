const express = require('express');
const router = express.Router();
const africastalking = require('../services/africastalking');
const ussdHandler = require('../services/ussdHandler');
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  sendSMS,
  getBalance
} = require('../controllers/africastalkingController');

router.post('/ussd', ussdHandler.handleRequest.bind(ussdHandler));
router.post('/sms', auth, requireRole('owner'), sendSMS);
router.get('/balance', auth, requireRole('owner'), getBalance);

module.exports = router;