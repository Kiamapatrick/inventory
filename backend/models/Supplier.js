const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  contactPerson: { type: String, trim: true },
  phone: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  address: { type: String, trim: true },
  kraPin: { type: String, trim: true, uppercase: true },
  paymentTerms: { type: Number, default: 30 },
  currency: { type: String, default: 'KES' },
  isActive: { type: Boolean, default: true },
  rating: { type: Number, default: 0, min: 0, max: 5 },
  notes: { type: String },
  categories: [{ type: String, trim: true }],
  leadTimeDays: { type: Number, default: 7 },
  minimumOrderValue: { type: Number, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

supplierSchema.index({ name: 1 });
supplierSchema.index({ isActive: 1 });
supplierSchema.index({ categories: 1 });

module.exports = mongoose.model('Supplier', supplierSchema);