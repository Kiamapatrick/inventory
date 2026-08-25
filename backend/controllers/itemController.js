const mongoose = require('mongoose');
const Item = require('../models/Item');
const Log = require('../models/Log');
const Location = require('../models/Location');

exports.addStock = async (req, res) => {
  try {
    const { name, size, price, quantity, location } = req.body;
    if (!name || !size || !price || !quantity) {
      return res.status(400).json({ msg: 'All fields required' });
    }

    let targetLocation = location;
    if (!targetLocation) {
      const defaultLoc = await Location.findOne({ isActive: true, type: { $in: ['warehouse', 'branch'] } });
      if (defaultLoc) targetLocation = defaultLoc._id;
    }

    const items = [];
    const ts = Date.now();
    for (let i = 0; i < quantity; i++) {
      items.push({
        name: name.trim(),
        size: size.trim(),
        price: parseFloat(price),
        sku: `${name.toUpperCase().replace(/\s+/g, '-')}-${size.toUpperCase()}-${ts}-${i}`,
        location: targetLocation
      });
    }

    const created = await Item.insertMany(items);

    // Log the action
    for (const item of created) {
      await Log.create({
        action: 'STOCK_ADD',
        itemId: item._id,
        userId: req.user.id,
        details: `Added ${name} size ${size}${targetLocation ? ` to ${targetLocation}` : ''}`
      });
    }

    res.json({ msg: `${quantity} item(s) added to stock`, count: created.length });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getAllItems = async (req, res) => {
  try {
    const { status, name, size, location } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (name) filter.name = new RegExp(name, 'i');
    if (size) filter.size = new RegExp(size, 'i');
    if (location) filter.location = location;

    const items = await Item.find(filter).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getGroupedItems = async (req, res) => {
  try {
    const { location } = req.query;
    const matchStage = {};
    if (location) matchStage.location = new mongoose.Types.ObjectId(location);

    const items = await Item.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: { name: '$name', size: '$size', price: '$price' },
          inStock: { $sum: { $cond: [{ $eq: ['$status', 'in_stock'] }, 1, 0] } },
          sold: { $sum: { $cond: [{ $eq: ['$status', 'sold'] }, 1, 0] } },
          missing: { $sum: { $cond: [{ $eq: ['$status', 'missing'] }, 1, 0] } },
          transferred: { $sum: { $cond: [{ $eq: ['$status', 'transferred'] }, 1, 0] } },
          total: { $sum: 1 }
        }
      },
      { $sort: { '_id.name': 1, '_id.size': 1 } }
    ]);

    res.json(items);
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.deleteItem = async (req, res) => {
  try {
    await Item.findByIdAndDelete(req.params.id);
    res.json({ msg: 'Item deleted' });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};
