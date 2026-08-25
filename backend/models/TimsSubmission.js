const mongoose = require('mongoose');

const timsSubmissionSchema = new mongoose.Schema({
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
  requestPayload: { type: mongoose.Schema.Types.Mixed, required: true },
  responsePayload: { type: mongoose.Schema.Types.Mixed },
  status: {
    type: String,
    enum: ['pending', 'submitted', 'acknowledged', 'failed', 'retry'],
    default: 'pending'
  },
  attempt: { type: Number, default: 1 },
  maxAttempts: { type: Number, default: 3 },
  error: { type: String },
  submittedAt: { type: Date },
  acknowledgedAt: { type: Date },
  nextRetryAt: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

timsSubmissionSchema.index({ invoiceId: 1 });
timsSubmissionSchema.index({ status: 1, nextRetryAt: 1 });
timsSubmissionSchema.index({ createdAt: -1 });

module.exports = mongoose.model('TimsSubmission', timsSubmissionSchema);