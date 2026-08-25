const tims = require('../services/tims');
const Invoice = require('../models/Invoice');
const TimsSubmission = require('../models/TimsSubmission');

exports.getTimsStatus = async (req, res) => {
  try {
    const adapter = tims.getAdapter();
    const pairResult = await adapter.pairDevice();
    
    const stats = await Invoice.aggregate([
      { $group: { _id: '$timsStatus', count: { $sum: 1 } } }
    ]);

    const pendingCount = await Invoice.countDocuments({ timsStatus: { $in: ['pending', 'failed'] } });

    res.json({
      mode: process.env.TIMS_MODE || 'mock',
      etrSerial: process.env.TIMS_ETR_SERIAL || 'ETR123456',
      paired: pairResult.success,
      deviceInfo: pairResult,
      invoiceStats: stats.reduce((acc, s) => ({ ...acc, [s._id]: s.count }), {}),
      pendingSubmissions: pendingCount
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.pairDevice = async (req, res) => {
  try {
    const adapter = tims.getAdapter();
    const result = await adapter.pairDevice();
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Pairing failed', error: err.message });
  }
};

exports.submitInvoice = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ msg: 'Invoice not found' });
    }

    const adapter = tims.getAdapter();
    const result = await adapter.submitInvoice(invoice);

    invoice.timsInvoiceNumber = result.timsInvoiceNumber;
    invoice.timsQrCode = result.qrCode;
    invoice.timsSubmittedAt = new Date();
    invoice.timsStatus = 'acknowledged';
    invoice.timsAcknowledgedAt = result.acknowledgedAt;
    invoice.timsError = null;
    await invoice.save();

    await TimsSubmission.create({
      invoiceId: invoice._id,
      requestPayload: adapter.formatInvoiceForTims(invoice, result.timsInvoiceNumber),
      responsePayload: result,
      status: 'acknowledged',
      submittedAt: new Date(),
      acknowledgedAt: result.acknowledgedAt
    });

    res.json({ msg: 'Invoice submitted to TIMS', result, invoice });
  } catch (err) {
    const invoice = await Invoice.findById(req.params.id);
    if (invoice) {
      invoice.timsStatus = 'failed';
      invoice.timsError = err.message;
      await invoice.save();
    }

    res.status(500).json({ msg: 'TIMS submission failed', error: err.message });
  }
};

exports.verifySubmission = async (req, res) => {
  try {
    const { timsInvoiceNumber } = req.params;
    const adapter = tims.getAdapter();
    const result = await adapter.verifySubmission(timsInvoiceNumber);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Verification failed', error: err.message });
  }
};

exports.getZReport = async (req, res) => {
  try {
    const { date } = req.query;
    const reportDate = date || new Date().toISOString().split('T')[0];
    
    const adapter = tims.getAdapter();
    const result = await adapter.getZReport(reportDate);
    
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: 'Z-Report generation failed', error: err.message });
  }
};

exports.getFailedSubmissions = async (req, res) => {
  try {
    const submissions = await TimsSubmission.find({ status: { $in: ['failed', 'retry'] } })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('invoiceId', 'invoiceNumber customerId')
      .populate({ path: 'invoiceId', populate: { path: 'customerId', select: 'name phone' } });

    res.json({ submissions });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.retryFailedSubmission = async (req, res) => {
  try {
    const submission = await TimsSubmission.findById(req.params.id).populate('invoiceId');
    if (!submission) {
      return res.status(404).json({ msg: 'Submission not found' });
    }

    const adapter = tims.getAdapter();
    const result = await adapter.submitInvoice(submission.invoiceId);

    submission.invoiceId.timsInvoiceNumber = result.timsInvoiceNumber;
    submission.invoiceId.timsQrCode = result.qrCode;
    submission.invoiceId.timsSubmittedAt = new Date();
    submission.invoiceId.timsStatus = 'acknowledged';
    submission.invoiceId.timsAcknowledgedAt = result.acknowledgedAt;
    submission.invoiceId.timsError = null;
    await submission.invoiceId.save();

    submission.status = 'acknowledged';
    submission.responsePayload = result;
    submission.acknowledgedAt = result.acknowledgedAt;
    submission.attempt++;
    await submission.save();

    await TimsSubmission.create({
      invoiceId: submission.invoiceId._id,
      requestPayload: adapter.formatInvoiceForTims(submission.invoiceId, result.timsInvoiceNumber),
      responsePayload: result,
      status: 'acknowledged',
      submittedAt: new Date(),
      acknowledgedAt: result.acknowledgedAt
    });

    res.json({ msg: 'Retry successful', result });
  } catch (err) {
    res.status(500).json({ msg: 'Retry failed', error: err.message });
  }
};