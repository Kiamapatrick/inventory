const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  size: { type: String, required: true },
  price: { type: Number, required: true },
  sku: { type: String, unique: true },
  status: {
    type: String,
    enum: ['in_stock', 'sold', 'missing'],
    default: 'in_stock'
  },
  soldAt: Date,
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Item', itemSchema);
