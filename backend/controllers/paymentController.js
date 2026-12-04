const Payment = require('../models/Payment');
const Item = require('../models/Item');
const Log = require('../models/Log');
const paystack = require('../services/paystack');
const crypto = require('crypto');

function generateReference() {
  return `PAY_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

exports.initializePayment = async (req, res) => {
  try {
    const { saleIds, email, phone, customerName } = req.body;

    if (!saleIds || !Array.isArray(saleIds) || saleIds.length === 0) {
      return res.status(400).json({ msg: 'Sale IDs required' });
    }

    const items = await Item.find({ _id: { $in: saleIds }, status: 'in_stock' });

    if (items.length !== saleIds.length) {
      return res.status(400).json({ msg: 'Some items not available' });
    }

    const amount = items.reduce((sum, item) => sum + item.price, 0);
    const reference = generateReference();

    const payment = await Payment.create({
      reference,
      amount,
      currency: 'KES',
      status: 'pending',
      customer: { email, phone, name: customerName },
      metadata: { saleIds, userId: req.user.id }
    });

    const callbackUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/pages/payment-success.html?reference=${reference}`;

    const paystackData = await paystack.initializeTransaction({
      reference,
      amount,
      email,
      phone,
      customerName,
      callbackUrl,
      metadata: { saleIds: saleIds.map(String), userId: req.user.id }
    });

    payment.paystackData.authorizationCode = paystackData.authorization?.authorization_code;
    await payment.save();

    res.json({
      msg: 'Payment initialized',
      payment: {
        reference: payment.reference,
        amount: payment.amount,
        status: payment.status
      },
      authorizationUrl: paystackData.authorization_url,
      accessCode: paystackData.access_code
    });
  } catch (err) {
    console.error('Payment init error:', err);
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.verifyPayment = async (req, res) => {
  try {
    const { reference } = req.params;

    const payment = await Payment.findOne({ reference });
    if (!payment) {
      return res.status(404).json({ msg: 'Payment not found' });
    }

    if (payment.status === 'success') {
      return res.json({ msg: 'Payment already verified', payment });
    }

    const paystackData = await paystack.verifyTransaction(reference);

    if (paystackData.status === 'success') {
      payment.status = 'success';
      payment.channel = paystackData.channel;
      payment.paystackData.transactionId = paystackData.id;
      payment.paystackData.authorizationCode = paystackData.authorization?.authorization_code;
      payment.paystackData.paidAt = new Date(paystackData.paid_at);
      payment.updatedAt = new Date();
      await payment.save();

      await Item.updateMany(
        { _id: { $in: payment.metadata.saleIds } },
        { status: 'sold', soldAt: new Date() }
      );

      for (const itemId of payment.metadata.saleIds) {
        const item = await Item.findById(itemId);
        if (item) {
          await Log.create({
            action: 'SALE',
            itemId: item._id,
            userId: payment.metadata.userId,
            details: `Sold ${item.name} size ${item.size} @ KES ${item.price} via ${payment.channel}`
          });
        }
      }

      return res.json({ msg: 'Payment verified successfully', payment });
    } else {
      payment.status = 'failed';
      payment.updatedAt = new Date();
      await payment.save();
      return res.status(400).json({ msg: 'Payment failed', payment });
    }
  } catch (err) {
    console.error('Payment verify error:', err);
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.paystackWebhook = async (req, res) => {
  try {
    const signature = req.headers['x-paystack-signature'];
    const payload = req.body;

    if (!await paystack.verifyWebhookSignature(payload, signature)) {
      return res.status(400).send('Invalid signature');
    }

    const event = JSON.parse(payload.toString());
    if (event.event === 'charge.success') {
      const reference = event.data.reference;
      const payment = await Payment.findOne({ reference });

      if (payment && payment.status !== 'success') {
        payment.status = 'success';
        payment.channel = event.data.channel;
        payment.paystackData.transactionId = event.data.id;
        payment.paystackData.authorizationCode = event.data.authorization?.authorization_code;
        payment.paystackData.paidAt = new Date(event.data.paid_at);
        payment.updatedAt = new Date();
        await payment.save();

        await Item.updateMany(
          { _id: { $in: payment.metadata.saleIds } },
          { status: 'sold', soldAt: new Date() }
        );

        for (const itemId of payment.metadata.saleIds) {
          const item = await Item.findById(itemId);
          if (item) {
            await Log.create({
              action: 'SALE',
              itemId: item._id,
              userId: payment.metadata.userId,
              details: `Sold ${item.name} size ${item.size} @ KES ${item.price} via ${payment.channel}`
            });
          }
        }
      }
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).send('Webhook error');
  }
};

exports.getPaymentHistory = async (req, res) => {
  try {
    const { from, to, status } = req.query;
    const filter = { 'metadata.userId': req.user.id };

    if (status) filter.status = status;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const payments = await Payment.find(filter).sort({ createdAt: -1 });
    res.json({ payments });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};