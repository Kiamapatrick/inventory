const Invoice = require('../models/Invoice');
const CreditTransaction = require('../models/CreditTransaction');
const Customer = require('../models/Customer');
const Item = require('../models/Item');
const tims = require('../services/tims');

exports.getZReport = async (req, res) => {
  try {
    const { date } = req.query;
    const reportDate = date || new Date().toISOString().split('T')[0];
    
    const dayStart = new Date(reportDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(reportDate);
    dayEnd.setHours(23, 59, 59, 999);

    const invoices = await Invoice.find({
      createdAt: { $gte: dayStart, $lte: dayEnd },
      status: { $ne: 'cancelled' }
    }).populate('customerId', 'name type');

    const cashSales = invoices.filter(i => i.timsStatus !== 'pending');
    const creditSales = invoices.filter(i => i.timsStatus === 'pending');

    const totals = invoices.reduce((acc, inv) => {
      acc.subtotal += inv.subtotal;
      acc.vat += inv.vatAmount;
      acc.total += inv.totalAmount;
      return acc;
    }, { subtotal: 0, vat: 0, total: 0 });

    const byPaymentMode = {
      cash: cashSales.reduce((sum, i) => sum + i.totalAmount, 0),
      credit: creditSales.reduce((sum, i) => sum + i.totalAmount, 0)
    };

    const byCustomerType = invoices.reduce((acc, inv) => {
      const type = inv.customerId?.type || 'retail';
      acc[type] = (acc[type] || 0) + inv.totalAmount;
      return acc;
    }, {});

    const timsReport = await tims.getAdapter().getZReport(reportDate);

    res.json({
      date: reportDate,
      summary: {
        totalInvoices: invoices.length,
        cancelledInvoices: await Invoice.countDocuments({ 
          createdAt: { $gte: dayStart, $lte: dayEnd }, 
          status: 'cancelled' 
        }),
        ...totals
      },
      byPaymentMode,
      byCustomerType,
      timsReport,
      invoices: invoices.map(inv => ({
        invoiceNumber: inv.invoiceNumber,
        timsInvoiceNumber: inv.timsInvoiceNumber,
        customerName: inv.customerId?.name,
        customerType: inv.customerId?.type,
        totalAmount: inv.totalAmount,
        timsStatus: inv.timsStatus,
        createdAt: inv.createdAt
      }))
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getVatReturn = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) {
      return res.status(400).json({ msg: 'Month parameter required (YYYY-MM)' });
    }

    const [year, monthNum] = month.split('-').map(Number);
    const startDate = new Date(year, monthNum - 1, 1);
    const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999);

    const invoices = await Invoice.find({
      createdAt: { $gte: startDate, $lte: endDate },
      status: { $ne: 'cancelled' }
    });

    const outputVat = invoices.reduce((sum, inv) => sum + inv.vatAmount, 0);
    const outputTaxable = invoices.reduce((sum, inv) => sum + inv.subtotal, 0);

    const creditNotes = await Invoice.find({
      createdAt: { $gte: startDate, $lte: endDate },
      status: 'refunded'
    });
    const creditNoteVat = creditNotes.reduce((sum, inv) => sum + inv.vatAmount, 0);

    const vatPayable = outputVat - creditNoteVat;

    res.json({
      period: month,
      outputTax: {
        taxableSales: outputTaxable,
        vatCollected: outputVat
      },
      inputTax: {
        deductibleVat: 0,
        notes: 'Input VAT tracking requires purchase invoice integration'
      },
      creditNotes: {
        count: creditNotes.length,
        vat: creditNoteVat
      },
      vatPayable: Math.max(0, vatPayable),
      generatedAt: new Date()
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getTimsAuditLog = async (req, res) => {
  try {
    const { from, to, status, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const submissions = await TimsSubmission.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('invoiceId', 'invoiceNumber timsInvoiceNumber customerId')
      .populate({ path: 'invoiceId', populate: { path: 'customerId', select: 'name' } });

    const total = await TimsSubmission.countDocuments(filter);

    res.json({ submissions, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getReceivablesReport = async (req, res) => {
  try {
    const { from, to } = req.query;
    const now = new Date();
    const filter = {};

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    } else {
      filter.dueDate = { $lt: now };
    }

    const overdueTransactions = await CreditTransaction.find({
      ...filter,
      type: 'sale',
      balanceAfter: { $gt: 0 }
    })
      .populate('customerId', 'name phone type creditLimit paymentTerms')
      .sort({ dueDate: 1 });

    const aging = { current: 0, days1_30: 0, days31_60: 0, days61_90: 0, over90: 0 };
    const customerSummary = {};

    for (const t of overdueTransactions) {
      const customer = t.customerId;
      if (!customer) continue;

      const daysOverdue = t.dueDate ? Math.ceil((now - new Date(t.dueDate)) / (1000 * 60 * 60 * 24)) : 0;
      const amount = t.balanceAfter;

      if (daysOverdue <= 0) aging.current += amount;
      else if (daysOverdue <= 30) aging.days1_30 += amount;
      else if (daysOverdue <= 60) aging.days31_60 += amount;
      else if (daysOverdue <= 90) aging.days61_90 += amount;
      else aging.over90 += amount;

      if (!customerSummary[customer._id]) {
        customerSummary[customer._id] = {
          customer: { _id: customer._id, name: customer.name, phone: customer.phone, type: customer.type },
          totalOutstanding: 0,
          overdueAmount: 0,
          invoices: []
        };
      }
      customerSummary[customer._id].totalOutstanding += amount;
      if (daysOverdue > 0) customerSummary[customer._id].overdueAmount += amount;
      customerSummary[customer._id].invoices.push({
        invoiceNumber: t.reference,
        amount,
        dueDate: t.dueDate,
        daysOverdue
      });
    }

    const summary = Object.values(customerSummary)
      .sort((a, b) => b.overdueAmount - a.overdueAmount);

    res.json({
      aging,
      totalOutstanding: Object.values(aging).reduce((a, b) => a + b, 0),
      customerCount: summary.length,
      customers: summary
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSalesSummary = async (req, res) => {
  try {
    const { from, to, groupBy = 'day' } = req.query;
    const filter = { status: { $ne: 'cancelled' } };

    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const invoices = await Invoice.find(filter).sort({ createdAt: 1 });

    const grouped = {};
    for (const inv of invoices) {
      let key;
      const date = new Date(inv.createdAt);
      if (groupBy === 'day') {
        key = date.toISOString().split('T')[0];
      } else if (groupBy === 'week') {
        const weekStart = new Date(date);
        weekStart.setDate(date.getDate() - date.getDay());
        key = weekStart.toISOString().split('T')[0];
      } else if (groupBy === 'month') {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      }

      if (!grouped[key]) {
        grouped[key] = { period: key, invoices: 0, subtotal: 0, vat: 0, total: 0, cash: 0, credit: 0 };
      }
      grouped[key].invoices++;
      grouped[key].subtotal += inv.subtotal;
      grouped[key].vat += inv.vatAmount;
      grouped[key].total += inv.totalAmount;
      if (inv.timsStatus !== 'pending') grouped[key].cash += inv.totalAmount;
      else grouped[key].credit += inv.totalAmount;
    }

    res.json({ period: groupBy, data: Object.values(grouped) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};