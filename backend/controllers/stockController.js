const Item = require('../models/Item');
const Log = require('../models/Log');

exports.summary = async (req, res) => {
  try {
    const [inStock, sold, missing] = await Promise.all([
      Item.countDocuments({ status: 'in_stock' }),
      Item.countDocuments({ status: 'sold' }),
      Item.countDocuments({ status: 'missing' })
    ]);

    const soldItems = await Item.find({ status: 'sold' });
    const totalRevenue = soldItems.reduce((sum, item) => sum + item.price, 0);

    res.json({ inStock, sold, missing, totalRevenue });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.stockCheck = async (req, res) => {
  try {
    const { name, size, counted } = req.body;

    if (!name || !size || counted === undefined) {
      return res.status(400).json({ msg: 'name, size, counted required' });
    }

    const items = await Item.find({ name, size, status: 'in_stock' });
    const expected = items.length;
    const difference = expected - parseInt(counted);

    if (difference > 0) {
      const toMark = items.slice(0, difference);
      for (let item of toMark) {
        item.status = 'missing';
        await item.save();

        await Log.create({
          action: 'MARK_MISSING',
          itemId: item._id,
          userId: req.user.id,
          details: `Stock check: ${name} ${size} — expected ${expected}, counted ${counted}`
        });
      }
    }

    await Log.create({
      action: 'STOCK_CHECK',
      userId: req.user.id,
      details: `Checked ${name} ${size}: expected ${expected}, counted ${counted}, missing ${Math.max(0, difference)}`
    });

    res.json({
      msg: 'Stock check complete',
      name,
      size,
      expected,
      counted: parseInt(counted),
      missing: Math.max(0, difference),
      surplus: difference < 0 ? Math.abs(difference) : 0
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};
