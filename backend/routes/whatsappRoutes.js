const express = require('express');
const router = express.Router();
const whatsapp = require('../services/whatsapp');
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');

router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const verifiedChallenge = whatsapp.verifyWebhook(mode, token, challenge);

  if (verifiedChallenge) {
    res.status(200).send(verifiedChallenge);
  } else {
    res.sendStatus(403);
  }
});

router.post('/webhook', (req, res) => {
  console.log('WhatsApp webhook:', JSON.stringify(req.body, null, 2));
  res.sendStatus(200);
});

router.post('/send-receipt', auth, async (req, res) => {
  try {
    const { phone, receiptData } = req.body;
    const result = await whatsapp.sendReceipt(phone, receiptData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/send-alert', auth, requireRole('owner'), async (req, res) => {
  try {
    const { phone, alertData } = req.body;
    const result = await whatsapp.sendStockAlert(phone, alertData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;