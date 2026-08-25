const mongoose = require('mongoose');

const paymentReminderSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  creditTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CreditTransaction', required: true },
  type: {
    type: String,
    enum: ['due_soon', 'due_today', 'overdue_3', 'overdue_7', 'overdue_14', 'final_notice'],
    required: true
  },
  channel: {
    type: String,
    enum: ['whatsapp'],
    default: 'whatsapp'
  },
  status: {
    type: String,
    enum: ['pending', 'sent', 'delivered', 'read', 'failed'],
    default: 'pending'
  },
  scheduledFor: { type: Date, required: true },
  sentAt: { type: Date },
  deliveredAt: { type: Date },
  readAt: { type: Date },
  error: { type: String },
  whatsappMessageId: { type: String },
  retryCount: { type: Number, default: 0 },
  maxRetries: { type: Number, default: 3 },
  createdAt: { type: Date, default: Date.now }
});

paymentReminderSchema.index({ customerId: 1, scheduledFor: 1 });
paymentReminderSchema.index({ status: 1, scheduledFor: 1 });
paymentReminderSchema.index({ creditTransactionId: 1 });
paymentReminderSchema.index({ type: 1 });

module.exports = mongoose.model('PaymentReminder', paymentReminderSchema);