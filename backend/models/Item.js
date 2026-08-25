const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  size: { type: String, required: true },
  price: { type: Number, required: true },
  sku: { type: String, unique: true },
  location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  status: {
    type: String,
    enum: ['in_stock', 'sold', 'missing', 'transferred'],
    default: 'in_stock'
  },
  soldAt: Date,
  createdAt: { type: Date, default: Date.now }
});

itemSchema.index({ location: 1, status: 1 });

module.exports = mongoose.model('Item', itemSchema);
