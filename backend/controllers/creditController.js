const Customer = require('../models/Customer');
const CreditTransaction = require('../models/CreditTransaction');
const Invoice = require('../models/Invoice');
const Item = require('../models/Item');
const Log = require('../models/Log');
const Payment = require('../models/Payment');
const tims = require('../services/tims');
const reminders = require('../services/reminders');
const crypto = require('crypto');

function generateInvoiceNumber() {
  return `INV${new Date().getFullYear()}${String(Date.now()).slice(-6)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function calculateDueDate(paymentTerms) {
  const due = new Date();
  due.setDate(due.getDate() + paymentTerms);
  return due;
}

exports.recordCreditSale = async (req, res) => {
  try {
    const { customerId, items, notes } = req.body;

    if (!customerId || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ msg: 'Customer and items required' });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    if (customer.status !== 'active') {
      return res.status(400).json({ msg: 'Customer account is not active' });
    }

    const itemIds = items.map(i => i.itemId);
    const dbItems = await Item.find({ _id: { $in: itemIds }, status: 'in_stock' });

    if (dbItems.length !== itemIds.length) {
      return res.status(400).json({ msg: 'Some items not available' });
    }

    let totalAmount = 0;
    const invoiceItems = [];

    for (const requestItem of items) {
      const dbItem = dbItems.find(i => i._id.toString() === requestItem.itemId);
      if (!dbItem) continue;

      const qty = requestItem.quantity || 1;
      const vatRate = 16;
      const unitPriceExclVat = dbItem.price / (1 + vatRate / 100);
      const vatAmount = (unitPriceExclVat * qty) * (vatRate / 100);
      const totalPrice = unitPriceExclVat * qty + vatAmount;

      invoiceItems.push({
        itemId: dbItem._id,
        name: dbItem.name,
        size: dbItem.size,
        quantity: qty,
        unitPrice: Math.round(unitPriceExclVat * 100) / 100,
        vatRate,
        vatAmount: Math.round(vatAmount * 100) / 100,
        totalPrice: Math.round(totalPrice * 100) / 100,
        sku: dbItem.sku
      });

      totalAmount += totalPrice;
    }

    if (customer.balance + totalAmount > customer.creditLimit) {
      return res.status(400).json({ 
        msg: `Credit limit exceeded. Available: KES ${customer.availableCredit}, Required: KES ${totalAmount.toLocaleString()}` 
      });
    }

    const dueDate = calculateDueDate(customer.paymentTerms);

    const invoice = await Invoice.create({
      invoiceNumber: generateInvoiceNumber(),
      customerId: customer._id,
      items: invoiceItems,
      status: 'issued',
      timsStatus: 'pending',
      notes,
      createdBy: req.user.id
    });

    const balanceBefore = customer.balance;
    const balanceAfter = balanceBefore + totalAmount;

    customer.balance = balanceAfter;
    await customer.save();

    const creditTransaction = await CreditTransaction.create({
      customerId: customer._id,
      type: 'sale',
      amount: totalAmount,
      balanceBefore,
      balanceAfter,
      reference: invoice.invoiceNumber,
      description: `Credit sale - ${invoice.items.length} item(s)`,
      dueDate,
      invoiceId: invoice._id,
      saleIds: invoiceItems.map(i => i.itemId),
      createdBy: req.user.id,
      metadata: { itemsCount: invoiceItems.length }
    });

    await Item.updateMany(
      { _id: { $in: invoiceItems.map(i => i.itemId) } },
      { status: 'sold', soldAt: new Date() }
    );

    for (const item of invoiceItems) {
      await Log.create({
        action: 'SALE',
        itemId: item.itemId,
        userId: req.user.id,
        details: `Credit sale ${item.name} ${item.size} @ KES ${item.totalPrice} (Invoice: ${invoice.invoiceNumber})`
      });
    }

    await submitInvoiceToTims(invoice);

    res.status(201).json({
      msg: 'Credit sale recorded',
      invoice,
      creditTransaction,
      customer: { balance: customer.balance, availableCredit: customer.availableCredit }
    });
  } catch (err) {
    console.error('Credit sale error:', err);
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

async function submitInvoiceToTims(invoice) {
  try {
    const adapter = tims.getAdapter();
    const result = await adapter.submitInvoice(invoice);

    invoice.timsInvoiceNumber = result.timsInvoiceNumber;
    invoice.timsQrCode = result.qrCode;
    invoice.timsSubmittedAt = new Date();
    invoice.timsStatus = 'acknowledged';
    invoice.timsAcknowledgedAt = result.acknowledgedAt;
    await invoice.save();

    await TimsSubmission.create({
      invoiceId: invoice._id,
      requestPayload: adapter.formatInvoiceForTims(invoice, result.timsInvoiceNumber),
      responsePayload: result,
      status: 'acknowledged',
      submittedAt: new Date(),
      acknowledgedAt: result.acknowledgedAt
    });

  } catch (err) {
    console.error('TIMS submission failed:', err);

    invoice.timsStatus = 'failed';
    invoice.timsError = err.message;
    await invoice.save();

    await TimsSubmission.create({
      invoiceId: invoice._id,
      requestPayload: tims.getAdapter().formatInvoiceForTims(invoice, 'PENDING'),
      responsePayload: { error: err.message },
      status: 'failed',
      error: err.message,
      submittedAt: new Date(),
      nextRetryAt: new Date(Date.now() + 30 * 60 * 1000)
    });
  }
}

exports.recordPayment = async (req, res) => {
  try {
    const { customerId, amount, reference, description, paymentId } = req.body;

    if (!customerId || !amount || amount <= 0) {
      return res.status(400).json({ msg: 'Customer and valid amount required' });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    if (amount > customer.balance) {
      return res.status(400).json({ msg: `Payment exceeds outstanding balance (KES ${customer.balance})` });
    }

    const balanceBefore = customer.balance;
    const balanceAfter = balanceBefore - amount;

    customer.balance = balanceAfter;
    await customer.save();

    const creditTransaction = await CreditTransaction.create({
      customerId: customer._id,
      type: 'payment',
      amount,
      balanceBefore,
      balanceAfter,
      reference: reference || `PAY_${Date.now()}`,
      description: description || 'Payment received',
      paidAt: new Date(),
      paymentId,
      createdBy: req.user.id
    });

    await Log.create({
      action: 'SALE',
      userId: req.user.id,
      details: `Payment received from ${customer.name} - KES ${amount} (Ref: ${creditTransaction.reference})`
    });

    res.json({
      msg: 'Payment recorded',
      creditTransaction,
      customer: { balance: customer.balance, availableCredit: customer.availableCredit }
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.recordAdjustment = async (req, res) => {
  try {
    const { customerId, type, amount, reference, description } = req.body;

    if (!customerId || !type || !amount) {
      return res.status(400).json({ msg: 'Customer, type, and amount required' });
    }

    if (!['adjustment', 'write_off', 'discount'].includes(type)) {
      return res.status(400).json({ msg: 'Invalid adjustment type' });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    const balanceBefore = customer.balance;
    let balanceAfter;

    if (type === 'write_off' || type === 'discount') {
      balanceAfter = Math.max(0, balanceBefore - amount);
    } else {
      balanceAfter = balanceBefore + amount;
    }

    customer.balance = balanceAfter;
    await customer.save();

    const creditTransaction = await CreditTransaction.create({
      customerId: customer._id,
      type,
      amount,
      balanceBefore,
      balanceAfter,
      reference: reference || `ADJ_${Date.now()}`,
      description: description || `${type} - ${amount > 0 ? 'increase' : 'decrease'}`,
      createdBy: req.user.id
    });

    await Log.create({
      action: 'SALE',
      userId: req.user.id,
      details: `${type.toUpperCase()} for ${customer.name} - KES ${amount} (Ref: ${creditTransaction.reference})`
    });

    res.json({
      msg: 'Adjustment recorded',
      creditTransaction,
      customer: { balance: customer.balance, availableCredit: customer.availableCredit }
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCreditTransactions = async (req, res) => {
  try {
    const { customerId, type, from, to, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (customerId) filter.customerId = customerId;
    if (type) filter.type = type;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const transactions = await CreditTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('customerId', 'name phone')
      .populate('invoiceId', 'invoiceNumber timsStatus')
      .populate('paymentId', 'reference status')
      .populate('createdBy', 'username');

    const total = await CreditTransaction.countDocuments(filter);

    res.json({ transactions, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.triggerReminder = async (req, res) => {
  try {
    const { customerId, transactionId, type } = req.body;
    await reminders.triggerManualReminder(customerId, transactionId, type);
    res.json({ msg: 'Reminder triggered' });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};