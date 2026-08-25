const Log = require('../models/Log');

exports.getLogs = async (req, res) => {
  try {
    const { action, limit = 50 } = req.query;
    const filter = {};
    if (action) filter.action = action;

    const logs = await Log.find(filter)
      .populate('userId', 'username role')
      .populate('itemId', 'name size price sku')
      .sort({ timestamp: -1 })
      .limit(parseInt(limit));

    res.json(logs);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};
