const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  type: {
    type: String,
    enum: ['warehouse', 'branch', 'franchise', 'agent'],
    default: 'branch'
  },
  address: { type: String, trim: true },
  phone: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  manager: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  parentLocation: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
  isActive: { type: Boolean, default: true },
  settings: {
    allowInterLocationTransfer: { type: Boolean, default: true },
    autoApproveTransfers: { type: Boolean, default: false },
    lowStockThreshold: { type: Number, default: 10 },
    currency: { type: String, default: 'KES' }
  },
  coordinates: {
    latitude: Number,
    longitude: Number
  },
  operatingHours: {
    open: { type: String, default: '08:00' },
    close: { type: String, default: '20:00' },
    timezone: { type: String, default: 'Africa/Nairobi' }
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

locationSchema.index({ type: 1, isActive: 1 });
locationSchema.index({ parentLocation: 1 });

locationSchema.virtual('children', {
  ref: 'Location',
  localField: '_id',
  foreignField: 'parentLocation'
});

locationSchema.set('toJSON', { virtuals: true });
locationSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Location', locationSchema);