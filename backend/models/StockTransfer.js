const mongoose = require('mongoose');

const transferItemSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  name: { type: String, required: true },
  size: { type: String },
  quantity: { type: Number, required: true, min: 1 },
  sku: { type: String }
}, { _id: false });

const stockTransferSchema = new mongoose.Schema({
  transferNumber: { type: String, required: true, unique: true },
  fromLocation: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
  toLocation: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
  items: [transferItemSchema],
  status: {
    type: String,
    enum: ['draft', 'requested', 'approved', 'dispatched', 'received', 'cancelled', 'partial'],
    default: 'draft'
  },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  requestedAt: { type: Date },
  approvedAt: { type: Date },
  dispatchedAt: { type: Date },
  receivedAt: { type: Date },
  notes: { type: String },
  dispatchNotes: { type: String },
  receiveNotes: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

stockTransferSchema.index({ fromLocation: 1, status: 1 });
stockTransferSchema.index({ toLocation: 1, status: 1 });
stockTransferSchema.index({ requestedBy: 1, createdAt: -1 });
stockTransferSchema.index({ status: 1, createdAt: -1 });

stockTransferSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('StockTransfer', stockTransferSchema);