const Location = require('../models/Location');
const Item = require('../models/Item');
const StockTransfer = require('../models/StockTransfer');

exports.createLocation = async (req, res) => {
  try {
    const { name, code, type, address, phone, email, manager, parentLocation, settings, coordinates, operatingHours } = req.body;

    if (!name || !code) {
      return res.status(400).json({ msg: 'Name and code are required' });
    }

    const existing = await Location.findOne({ code: code.toUpperCase() });
    if (existing) {
      return res.status(400).json({ msg: 'Location code already exists' });
    }

    const location = await Location.create({
      name,
      code: code.toUpperCase(),
      type: type || 'branch',
      address,
      phone,
      email,
      manager,
      parentLocation,
      settings,
      coordinates,
      operatingHours,
      createdBy: req.user.id
    });

    res.status(201).json({ msg: 'Location created', location });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getLocations = async (req, res) => {
  try {
    const { type, isActive, parentLocation, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (type) filter.type = type;
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    if (parentLocation) filter.parentLocation = parentLocation;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const locations = await Location.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('manager', 'username')
      .populate('parentLocation', 'name code')
      .populate('createdBy', 'username');

    const total = await Location.countDocuments(filter);

    res.json({ locations, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getLocation = async (req, res) => {
  try {
    const location = await Location.findById(req.params.id)
      .populate('manager', 'username')
      .populate('parentLocation', 'name code')
      .populate('createdBy', 'username');

    if (!location) {
      return res.status(404).json({ msg: 'Location not found' });
    }

    const children = await Location.find({ parentLocation: location._id, isActive: true });
    const stockSummary = await Item.aggregate([
      { $match: { location: location._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    res.json({ location, children, stockSummary });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.updateLocation = async (req, res) => {
  try {
    const { name, type, address, phone, email, manager, parentLocation, settings, coordinates, operatingHours, isActive } = req.body;

    const location = await Location.findById(req.params.id);
    if (!location) {
      return res.status(404).json({ msg: 'Location not found' });
    }

    if (parentLocation && parentLocation.toString() === location._id.toString()) {
      return res.status(400).json({ msg: 'Location cannot be its own parent' });
    }

    const updates = { updatedAt: new Date() };
    if (name) updates.name = name;
    if (type) updates.type = type;
    if (address !== undefined) updates.address = address;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (manager !== undefined) updates.manager = manager;
    if (parentLocation !== undefined) updates.parentLocation = parentLocation;
    if (settings) updates.settings = { ...location.settings, ...settings };
    if (coordinates) updates.coordinates = coordinates;
    if (operatingHours) updates.operatingHours = { ...location.operatingHours, ...operatingHours };
    if (isActive !== undefined) updates.isActive = isActive;

    const updated = await Location.findByIdAndUpdate(req.params.id, updates, { new: true });
    res.json({ msg: 'Location updated', location: updated });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.deleteLocation = async (req, res) => {
  try {
    const location = await Location.findById(req.params.id);
    if (!location) {
      return res.status(404).json({ msg: 'Location not found' });
    }

    const hasChildren = await Location.exists({ parentLocation: location._id });
    if (hasChildren) {
      return res.status(400).json({ msg: 'Cannot delete location with child locations' });
    }

    const hasStock = await Item.exists({ location: location._id });
    if (hasStock) {
      return res.status(400).json({ msg: 'Cannot delete location with existing stock' });
    }

    const hasTransfers = await StockTransfer.exists({ 
      $or: [{ fromLocation: location._id }, { toLocation: location._id }],
      status: { $nin: ['cancelled', 'received'] }
    });
    if (hasTransfers) {
      return res.status(400).json({ msg: 'Cannot delete location with active transfers' });
    }

    await location.deleteOne();
    res.json({ msg: 'Location deleted' });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getLocationStock = async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const filter = { location: req.params.id };
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const items = await Item.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Item.countDocuments(filter);
    res.json({ items, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};