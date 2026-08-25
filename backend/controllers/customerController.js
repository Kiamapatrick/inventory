const Customer = require('../models/Customer');
const CreditTransaction = require('../models/CreditTransaction');

exports.createCustomer = async (req, res) => {
  try {
    const { name, phone, email, type, kraPin, businessName, address, creditLimit, paymentTerms, notes } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ msg: 'Name and phone are required' });
    }

    const existing = await Customer.findOne({ phone });
    if (existing) {
      return res.status(400).json({ msg: 'Customer with this phone already exists' });
    }

    const customer = await Customer.create({
      name,
      phone,
      email,
      type: type || 'retail',
      kraPin,
      businessName,
      address,
      creditLimit: creditLimit || parseInt(process.env.DEFAULT_CREDIT_LIMIT) || 50000,
      paymentTerms: paymentTerms || parseInt(process.env.DEFAULT_PAYMENT_TERMS) || 30,
      notes,
      createdBy: req.user.id
    });

    res.status(201).json({ msg: 'Customer created', customer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCustomers = async (req, res) => {
  try {
    const { type, status, search, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (type) filter.type = type;
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { kraPin: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const customers = await Customer.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('createdBy', 'username');

    const total = await Customer.countDocuments(filter);

    res.json({ customers, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCustomer = async (req, res) => {
  try {
    const customer = await Customer.findById(req.params.id).populate('createdBy', 'username');
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    const ledger = await CreditTransaction.find({ customerId: customer._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('invoiceId', 'invoiceNumber timsStatus')
      .populate('paymentId', 'reference status')
      .populate('createdBy', 'username');

    const overdue = ledger.filter(t => t.dueDate && new Date(t.dueDate) < new Date() && t.balanceAfter > 0);
    const totalOverdue = overdue.reduce((sum, t) => sum + t.balanceAfter, 0);

    res.json({ 
      customer, 
      ledger, 
      summary: {
        totalTransactions: ledger.length,
        overdueCount: overdue.length,
        totalOverdue,
        availableCredit: customer.availableCredit,
        isOverLimit: customer.isOverLimit
      }
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.updateCustomer = async (req, res) => {
  try {
    const { name, email, type, kraPin, businessName, address, creditLimit, paymentTerms, status, notes } = req.body;
    
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    if (creditLimit !== undefined && creditLimit < customer.balance) {
      return res.status(400).json({ msg: 'Credit limit cannot be less than current balance' });
    }

    const updates = { updatedAt: new Date() };
    if (name) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (type) updates.type = type;
    if (kraPin !== undefined) updates.kraPin = kraPin;
    if (businessName !== undefined) updates.businessName = businessName;
    if (address !== undefined) updates.address = address;
    if (creditLimit !== undefined) updates.creditLimit = creditLimit;
    if (paymentTerms !== undefined) updates.paymentTerms = paymentTerms;
    if (status) updates.status = status;
    if (notes !== undefined) updates.notes = notes;

    const updated = await Customer.findByIdAndUpdate(req.params.id, updates, { new: true });
    res.json({ msg: 'Customer updated', customer: updated });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCustomerStatement = async (req, res) => {
  try {
    const { from, to } = req.query;
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    const filter = { customerId: customer._id };
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const transactions = await CreditTransaction.find(filter)
      .sort({ createdAt: 1 })
      .populate('invoiceId', 'invoiceNumber timsStatus')
      .populate('paymentId', 'reference status')
      .populate('createdBy', 'username');

    const aging = { current: 0, days30: 0, days60: 0, days90: 0, over90: 0 };
    const now = new Date();

    for (const t of transactions) {
      if (t.type === 'sale' && t.balanceAfter > 0 && t.dueDate) {
        const daysOverdue = Math.ceil((now - new Date(t.dueDate)) / (1000 * 60 * 60 * 24));
        if (daysOverdue <= 0) aging.current += t.balanceAfter;
        else if (daysOverdue <= 30) aging.days30 += t.balanceAfter;
        else if (daysOverdue <= 60) aging.days60 += t.balanceAfter;
        else if (daysOverdue <= 90) aging.days90 += t.balanceAfter;
        else aging.over90 += t.balanceAfter;
      }
    }

    res.json({ customer, transactions, aging, generatedAt: new Date() });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getCustomerBalance = async (req, res) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ msg: 'Customer not found' });
    }

    const recentTransactions = await CreditTransaction.find({ customerId: customer._id })
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({ 
      customer: { _id: customer._id, name: customer.name, phone: customer.phone },
      balance: customer.balance,
      creditLimit: customer.creditLimit,
      availableCredit: customer.availableCredit,
      isOverLimit: customer.isOverLimit,
      paymentTerms: customer.paymentTerms,
      recentTransactions
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};