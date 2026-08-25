const Item = require('../models/Item');
const Log = require('../models/Log');
const Payment = require('../models/Payment');

exports.makeSale = async (req, res) => {
  try {
    const { name, size, quantity, paymentMethod, paymentDetails } = req.body;

    if (!name || !size || !quantity) {
      return res.status(400).json({ msg: 'name, size, and quantity required' });
    }

    const available = await Item.find({ name, size, status: 'in_stock' }).limit(quantity);

    if (available.length < quantity) {
      return res.status(400).json({
        msg: `Only ${available.length} item(s) available, requested ${quantity}`
      });
    }

    const itemIds = available.map(i => i._id);
    const amount = available.reduce((sum, item) => sum + item.price, 0);

    if (paymentMethod === 'paystack') {
      const reference = `SALE_${Date.now()}_${require('crypto').randomBytes(4).toString('hex').toUpperCase()}`;

      const payment = await Payment.create({
        reference,
        amount,
        currency: 'KES',
        status: 'pending',
        customer: paymentDetails?.customer || {},
        metadata: { saleIds: itemIds, userId: req.user.id }
      });

      return res.json({
        msg: 'Sale pending payment',
        payment: { reference: payment.reference, amount: payment.amount },
        items: available,
        requiresPayment: true
      });
    }

    await Item.updateMany(
      { _id: { $in: itemIds } },
      { status: 'sold', soldAt: new Date() }
    );

    for (const item of available) {
      await Log.create({
        action: 'SALE',
        itemId: item._id,
        userId: req.user.id,
        details: `Sold ${name} size ${size} @ KES ${item.price} (cash)`
      });
    }

    res.json({
      msg: `${quantity} item(s) sold successfully`,
      soldItems: itemIds,
      requiresPayment: false
    });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getSalesHistory = async (req, res) => {
  try {
    const { from, to } = req.query;
    const filter = { status: 'sold' };

    if (from || to) {
      filter.soldAt = {};
      if (from) filter.soldAt.$gte = new Date(from);
      if (to) filter.soldAt.$lte = new Date(to);
    }

    const sales = await require('../models/Item').find(filter).sort({ soldAt: -1 });

    const total = sales.reduce((sum, item) => sum + item.price, 0);

    res.json({ sales, total, count: sales.length });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};
