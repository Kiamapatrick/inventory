const Supplier = require('../models/Supplier');
const PurchaseOrder = require('../models/PurchaseOrder');

exports.createSupplier = async (req, res) => {
  try {
    const { name, code, contactPerson, phone, email, address, kraPin, paymentTerms, currency, categories, leadTimeDays, minimumOrderValue, notes } = req.body;

    if (!name || !code) {
      return res.status(400).json({ msg: 'Name and code are required' });
    }

    const existing = await Supplier.findOne({ code: code.toUpperCase() });
    if (existing) {
      return res.status(400).json({ msg: 'Supplier code already exists' });
    }

    const supplier = await Supplier.create({
      name,
      code: code.toUpperCase(),
      contactPerson,
      phone,
      email,
      address,
      kraPin,
      paymentTerms: paymentTerms || 30,
      currency: currency || 'KES',
      categories,
      leadTimeDays: leadTimeDays || 7,
      minimumOrderValue: minimumOrderValue || 0,
      notes,
      createdBy: req.user.id
    });

    res.status(201).json({ msg: 'Supplier created', supplier });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSuppliers = async (req, res) => {
  try {
    const { isActive, category, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (isActive !== undefined) filter.isActive = isActive === 'true';
    if (category) filter.categories = category;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const suppliers = await Supplier.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('createdBy', 'username');

    const total = await Supplier.countDocuments(filter);
    res.json({ suppliers, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSupplier = async (req, res) => {
  try {
    const supplier = await Supplier.findById(req.params.id).populate('createdBy', 'username');
    if (!supplier) {
      return res.status(404).json({ msg: 'Supplier not found' });
    }

    const pos = await PurchaseOrder.find({ supplierId: supplier._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('locationId', 'name code');

    res.json({ supplier, recentOrders: pos });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.updateSupplier = async (req, res) => {
  try {
    const { name, contactPerson, phone, email, address, kraPin, paymentTerms, currency, isActive, rating, categories, leadTimeDays, minimumOrderValue, notes } = req.body;

    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      return res.status(404).json({ msg: 'Supplier not found' });
    }

    const updates = { updatedAt: new Date() };
    if (name) updates.name = name;
    if (contactPerson !== undefined) updates.contactPerson = contactPerson;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (address !== undefined) updates.address = address;
    if (kraPin !== undefined) updates.kraPin = kraPin;
    if (paymentTerms !== undefined) updates.paymentTerms = paymentTerms;
    if (currency) updates.currency = currency;
    if (isActive !== undefined) updates.isActive = isActive;
    if (rating !== undefined) updates.rating = rating;
    if (categories) updates.categories = categories;
    if (leadTimeDays !== undefined) updates.leadTimeDays = leadTimeDays;
    if (minimumOrderValue !== undefined) updates.minimumOrderValue = minimumOrderValue;
    if (notes !== undefined) updates.notes = notes;

    const updated = await Supplier.findByIdAndUpdate(req.params.id, updates, { new: true });
    res.json({ msg: 'Supplier updated', supplier: updated });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.deleteSupplier = async (req, res) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      return res.status(404).json({ msg: 'Supplier not found' });
    }

    const hasOrders = await PurchaseOrder.exists({ supplierId: supplier._id });
    if (hasOrders) {
      return res.status(400).json({ msg: 'Cannot delete supplier with existing orders' });
    }

    await supplier.deleteOne();
    res.json({ msg: 'Supplier deleted' });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};