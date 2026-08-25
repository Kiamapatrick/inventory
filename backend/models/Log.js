const mongoose = require('mongoose');

const logSchema = new mongoose.Schema({
  action: {
    type: String,
    enum: ['SALE', 'STOCK_ADD', 'STOCK_CHECK', 'MARK_MISSING'],
    required: true
  },
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  details: String,
  timestamp: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Log', logSchema);
