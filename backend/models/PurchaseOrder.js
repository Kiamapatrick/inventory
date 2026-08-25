const mongoose = require('mongoose');

const poItemSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
  supplierSku: { type: String, trim: true },
  name: { type: String, required: true },
  description: { type: String },
  size: { type: String },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  vatRate: { type: Number, default: 16 },
  vatAmount: { type: Number, default: 0 },
  totalPrice: { type: Number, required: true },
  receivedQuantity: { type: Number, default: 0 },
  locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' }
}, { _id: false });

const purchaseOrderSchema = new mongoose.Schema({
  poNumber: { type: String, required: true, unique: true },
  supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
  locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
  items: [poItemSchema],
  subtotal: { type: Number, default: 0 },
  vatAmount: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  currency: { type: String, default: 'KES' },
  status: {
    type: String,
    enum: ['draft', 'sent', 'acknowledged', 'confirmed', 'partial', 'received', 'cancelled'],
    default: 'draft'
  },
  expectedDate: { type: Date },
  orderedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  orderedAt: { type: Date },
  acknowledgedAt: { type: Date },
  receivedAt: { type: Date },
  notes: { type: String },
  supplierNotes: { type: String },
  internalNotes: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

purchaseOrderSchema.index({ supplierId: 1, status: 1 });
purchaseOrderSchema.index({ locationId: 1, status: 1 });
purchaseOrderSchema.index({ status: 1, createdAt: -1 });
purchaseOrderSchema.index({ orderedBy: 1 });

purchaseOrderSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  this.vatAmount = this.items.reduce((sum, item) => sum + (item.vatAmount || 0), 0);
  this.subtotal = this.items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0) - this.vatAmount;
  this.totalAmount = this.subtotal + this.vatAmount;
  next();
});

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);