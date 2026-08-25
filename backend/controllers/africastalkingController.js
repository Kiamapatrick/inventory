const africastalking = require('../services/africastalking');

exports.sendSMS = async (req, res) => {
  try {
    const { to, message, options } = req.body;

    if (!to || !message) {
      return res.status(400).json({ msg: 'Recipient and message required' });
    }

    const result = await africastalking.sendSMS(to, message, options);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.sendBulkSMS = async (req, res) => {
  try {
    const { messages } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ msg: 'Messages array required' });
    }

    const results = await africastalking.sendBulkSMS(messages);
    res.json({ results });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getBalance = async (req, res) => {
  try {
    const result = await africastalking.getBalance();
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.createSubscription = async (req, res) => {
  try {
    const { shortCode, keyword, phoneNumber } = req.body;
    const result = await africastalking.createSubscription(shortCode, keyword, phoneNumber);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.fetchSubscriptions = async (req, res) => {
  try {
    const { shortCode, keyword, lastReceivedId } = req.query;
    const result = await africastalking.fetchSubscriptions(shortCode, keyword, lastReceivedId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};