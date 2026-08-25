const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const TimsSubmission = require('../models/TimsSubmission');
const tims = require('../services/tims');
const QRCode = require('qrcode');

exports.getInvoices = async (req, res) => {
  try {
    const { customerId, status, timsStatus, from, to, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (customerId) filter.customerId = customerId;
    if (status) filter.status = status;
    if (timsStatus) filter.timsStatus = timsStatus;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const invoices = await Invoice.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('customerId', 'name phone type')
      .populate('createdBy', 'username');

    const total = await Invoice.countDocuments(filter);

    res.json({ invoices, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getInvoice = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customerId', 'name phone email kraPin businessName address type')
      .populate('createdBy', 'username');

    if (!invoice) {
      return res.status(404).json({ msg: 'Invoice not found' });
    }

    const submissions = await TimsSubmission.find({ invoiceId: invoice._id })
      .sort({ createdAt: -1 });

    res.json({ invoice, submissions });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getInvoicePdf = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customerId', 'name phone email kraPin businessName address type');

    if (!invoice) {
      return res.status(404).json({ msg: 'Invoice not found' });
    }

    const html = generateInvoiceHtml(invoice);
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.retryTimsSubmission = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ msg: 'Invoice not found' });
    }

    if (invoice.timsStatus === 'acknowledged') {
      return res.status(400).json({ msg: 'Invoice already acknowledged by TIMS' });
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

    res.json({ msg: 'TIMS submission successful', invoice });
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

exports.cancelInvoice = async (req, res) => {
  try {
    const { reason } = req.body;
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ msg: 'Invoice not found' });
    }

    if (invoice.status === 'cancelled') {
      return res.status(400).json({ msg: 'Invoice already cancelled' });
    }

    invoice.status = 'cancelled';
    invoice.notes = (invoice.notes || '') + `\nCancelled: ${reason || 'No reason provided'}`;
    await invoice.save();

    res.json({ msg: 'Invoice cancelled', invoice });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

function generateInvoiceHtml(invoice) {
  const customer = invoice.customerId || {};
  const date = new Date(invoice.createdAt).toLocaleDateString('en-KE', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  const itemsHtml = invoice.items.map((item, index) => `
    <tr>
      <td style="padding: 8px; border: 1px solid #ddd;">${index + 1}</td>
      <td style="padding: 8px; border: 1px solid #ddd;">${item.name}${item.size ? ` (${item.size})` : ''}</td>
      <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${item.quantity}</td>
      <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">KES ${item.unitPrice.toLocaleString()}</td>
      <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">${item.vatRate}%</td>
      <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">KES ${item.vatAmount.toLocaleString()}</td>
      <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">KES ${item.totalPrice.toLocaleString()}</td>
    </tr>
  `).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice ${invoice.invoiceNumber}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; }
    .header { display: flex; justify-content: space-between; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
    .seller, .buyer { width: 45%; }
    .invoice-info { text-align: right; }
    .invoice-title { font-size: 28px; font-weight: bold; color: #2c3e50; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    th { background: #2c3e50; color: white; padding: 10px; border: 1px solid #ddd; }
    .totals { width: 40%; margin-left: auto; }
    .total-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; }
    .total-row.final { font-weight: bold; font-size: 18px; border-top: 2px solid #333; border-bottom: 2px solid #333; }
    .qr-code { text-align: center; margin: 20px 0; }
    .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666; }
    .tims-info { background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0; font-size: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="seller">
      <h2>${process.env.TIMS_BUSINESS_NAME || 'StockOS Business'}</h2>
      <p>PIN: ${process.env.TIMS_TAXPAYER_PIN || 'A001234567X'}</p>
      <p>ETR: ${process.env.TIMS_ETR_SERIAL || 'ETR123456'}</p>
      <p>Nairobi, Kenya</p>
    </div>
    <div class="invoice-info">
      <div class="invoice-title">TAX INVOICE</div>
      <p><strong>Invoice:</strong> ${invoice.invoiceNumber}</p>
      <p><strong>Date:</strong> ${date}</p>
      ${invoice.timsInvoiceNumber ? `<p><strong>TIMS #:</strong> ${invoice.timsInvoiceNumber}</p>` : ''}
    </div>
  </div>

  <div class="buyer">
    <h3>Bill To:</h3>
    <p><strong>${customer.businessName || customer.name}</strong></p>
    ${customer.kraPin ? `<p>PIN: ${customer.kraPin}</p>` : ''}
    <p>Phone: ${customer.phone}</p>
    ${customer.address ? `<p>${customer.address}</p>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 5%;">#</th>
        <th style="width: 30%;">Description</th>
        <th style="width: 10%;">Qty</th>
        <th style="width: 15%;">Unit Price</th>
        <th style="width: 10%;">VAT %</th>
        <th style="width: 15%;">VAT Amt</th>
        <th style="width: 15%;">Total</th>
      </tr>
    </thead>
    <tbody>
      ${itemsHtml}
    </tbody>
  </table>

  <div class="totals">
    <div class="total-row"><span>Subtotal (excl. VAT)</span><span>KES ${invoice.subtotal.toLocaleString()}</span></div>
    <div class="total-row"><span>VAT (${invoice.items[0]?.vatRate || 16}%)</span><span>KES ${invoice.vatAmount.toLocaleString()}</span></div>
    <div class="total-row final"><span>Total Amount</span><span>KES ${invoice.totalAmount.toLocaleString()}</span></div>
  </div>

  ${invoice.timsQrCode ? `
  <div class="qr-code">
    <img src="${invoice.timsQrCode}" alt="TIMS QR Code" style="width: 150px; height: 150px;">
    <p><small>Scan to verify on KRA TIMS portal</small></p>
  </div>
  ` : ''}

  <div class="tims-info">
    <strong>TIMS Status:</strong> ${invoice.timsStatus.toUpperCase()}<br>
    ${invoice.timsInvoiceNumber ? `<strong>TIMS Invoice #:</strong> ${invoice.timsInvoiceNumber}<br>` : ''}
    ${invoice.timsSubmittedAt ? `<strong>Submitted:</strong> ${new Date(invoice.timsSubmittedAt).toLocaleString()}<br>` : ''}
    ${invoice.timsAcknowledgedAt ? `<strong>Acknowledged:</strong> ${new Date(invoice.timsAcknowledgedAt).toLocaleString()}<br>` : ''}
    ${invoice.timsError ? `<strong>Error:</strong> ${invoice.timsError}` : ''}
  </div>

  <div class="footer">
    <p>This invoice is generated electronically and is valid without signature per KRA TIMS regulations.</p>
    <p>For verification, visit the KRA TIMS portal or scan the QR code above.</p>
  </div>
</body>
</html>
  `;
}