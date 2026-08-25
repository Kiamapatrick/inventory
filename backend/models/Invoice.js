const mongoose = require('mongoose');

const invoiceItemSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
  name: { type: String, required: true },
  size: { type: String },
  quantity: { type: Number, required: true, default: 1 },
  unitPrice: { type: Number, required: true },
  vatRate: { type: Number, default: 16 },
  vatAmount: { type: Number, default: 0 },
  totalPrice: { type: Number, required: true },
  sku: { type: String }
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true, unique: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  items: [invoiceItemSchema],
  subtotal: { type: Number, required: true, default: 0 },
  vatAmount: { type: Number, required: true, default: 0 },
  totalAmount: { type: Number, required: true, default: 0 },
  currency: { type: String, default: 'KES' },
  status: {
    type: String,
    enum: ['draft', 'issued', 'cancelled', 'refunded'],
    default: 'draft'
  },
  timsStatus: {
    type: String,
    enum: ['pending', 'submitted', 'acknowledged', 'failed', 'not_required'],
    default: 'pending'
  },
  timsInvoiceNumber: { type: String },
  timsQrCode: { type: String },
  timsSubmittedAt: { type: Date },
  timsAcknowledgedAt: { type: Date },
  timsError: { type: String },
  zReportDate: { type: Date },
  notes: { type: String },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

invoiceSchema.index({ customerId: 1, createdAt: -1 });
invoiceSchema.index({ timsStatus: 1 });
invoiceSchema.index({ zReportDate: 1 });
invoiceSchema.index({ createdAt: -1 });

invoiceSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  this.vatAmount = this.items.reduce((sum, item) => sum + (item.vatAmount || 0), 0);
  this.subtotal = this.items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0) - this.vatAmount;
  this.totalAmount = this.subtotal + this.vatAmount;
  next();
});

module.exports = mongoose.model('Invoice', invoiceSchema);