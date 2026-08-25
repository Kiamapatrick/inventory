const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  reference: { type: String, required: true, unique: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'KES' },
  status: {
    type: String,
    enum: ['pending', 'success', 'failed', 'cancelled'],
    default: 'pending'
  },
  channel: String,
  customer: {
    email: String,
    phone: String,
    name: String
  },
  metadata: {
    saleIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Item' }],
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  paystackData: {
    transactionId: String,
    authorizationCode: String,
    paidAt: Date
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

paymentSchema.index({ reference: 1 });
paymentSchema.index({ 'metadata.userId': 1 });
paymentSchema.index({ status: 1 });

module.exports = mongoose.model('Payment', paymentSchema);