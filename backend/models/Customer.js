const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true },
  type: {
    type: String,
    enum: ['wholesale', 'retail'],
    default: 'retail'
  },
  kraPin: { type: String, trim: true, uppercase: true },
  businessName: { type: String, trim: true },
  address: { type: String, trim: true },
  creditLimit: { type: Number, default: 50000 },
  paymentTerms: { type: Number, default: 30 },
  balance: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['active', 'blocked', 'suspended'],
    default: 'active'
  },
  notes: { type: String },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

customerSchema.index({ phone: 1 });
customerSchema.index({ email: 1 });
customerSchema.index({ kraPin: 1 });
customerSchema.index({ type: 1, status: 1 });

customerSchema.virtual('isOverLimit').get(function() {
  return this.balance > this.creditLimit;
});

customerSchema.virtual('availableCredit').get(function() {
  return Math.max(0, this.creditLimit - this.balance);
});

customerSchema.set('toJSON', { virtuals: true });
customerSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Customer', customerSchema);