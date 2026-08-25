const mongoose = require('mongoose');

const creditTransactionSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  type: {
    type: String,
    enum: ['sale', 'payment', 'adjustment', 'write_off', 'discount'],
    required: true
  },
  amount: { type: Number, required: true },
  balanceBefore: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  reference: { type: String, trim: true },
  description: { type: String, trim: true },
  dueDate: { type: Date },
  paidAt: { type: Date },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
  saleIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Item' }],
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  metadata: { type: mongoose.Schema.Types.Mixed },
  createdAt: { type: Date, default: Date.now }
});

creditTransactionSchema.index({ customerId: 1, createdAt: -1 });
creditTransactionSchema.index({ type: 1 });
creditTransactionSchema.index({ reference: 1 });
creditTransactionSchema.index({ dueDate: 1 });
creditTransactionSchema.index({ createdBy: 1 });

module.exports = mongoose.model('CreditTransaction', creditTransactionSchema);