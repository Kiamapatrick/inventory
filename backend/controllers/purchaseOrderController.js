const PurchaseOrder = require('../models/PurchaseOrder');
const Supplier = require('../models/Supplier');
const Location = require('../models/Location');
const Item = require('../models/Item');
const Log = require('../models/Log');
const crypto = require('crypto');

function generatePONumber() {
  return `PO${new Date().getFullYear()}${String(Date.now()).slice(-6)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

exports.createPO = async (req, res) => {
  try {
    const { supplierId, locationId, items, expectedDate, notes } = req.body;

    if (!supplierId || !locationId || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ msg: 'Supplier, location, and items required' });
    }

    const [supplier, location] = await Promise.all([
      Supplier.findById(supplierId),
      Location.findById(locationId)
    ]);

    if (!supplier || !location) {
      return res.status(404).json({ msg: 'Supplier or location not found' });
    }

    if (!supplier.isActive) {
      return res.status(400).json({ msg: 'Supplier is not active' });
    }

    const totalAmount = items.reduce((sum, item) => sum + (item.totalPrice || (item.unitPrice * item.quantity)), 0);
    if (totalAmount < supplier.minimumOrderValue) {
      return res.status(400).json({ msg: `Order below minimum value of ${supplier.currency} ${supplier.minimumOrderValue}` });
    }

    const poItems = items.map(item => ({
      itemId: item.itemId,
      supplierSku: item.supplierSku,
      name: item.name,
      description: item.description,
      size: item.size,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatRate: item.vatRate || 16,
      vatAmount: item.vatAmount || 0,
      totalPrice: item.totalPrice || (item.unitPrice * item.quantity),
      locationId: item.locationId || locationId
    }));

    const po = await PurchaseOrder.create({
      poNumber: generatePONumber(),
      supplierId,
      locationId,
      items: poItems,
      status: 'draft',
      expectedDate: expectedDate ? new Date(expectedDate) : null,
      notes,
      orderedBy: req.user.id
    });

    res.status(201).json({ msg: 'Purchase order created', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getPOs = async (req, res) => {
  try {
    const { supplierId, locationId, status, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (supplierId) filter.supplierId = supplierId;
    if (locationId) filter.locationId = locationId;
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const pos = await PurchaseOrder.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('supplierId', 'name code contactPerson phone')
      .populate('locationId', 'name code')
      .populate('orderedBy', 'username');

    const total = await PurchaseOrder.countDocuments(filter);
    res.json({ purchaseOrders: pos, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getPO = async (req, res) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id)
      .populate('supplierId', 'name code contactPerson phone email address kraPin paymentTerms')
      .populate('locationId', 'name code address phone')
      .populate('orderedBy', 'username')
      .populate('acknowledgedBy', 'username')
      .populate('receivedBy', 'username');

    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    res.json({ purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.sendPO = async (req, res) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id).populate('supplierId');
    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    if (po.status !== 'draft') {
      return res.status(400).json({ msg: 'Only draft orders can be sent' });
    }

    po.status = 'sent';
    po.orderedAt = new Date();
    await po.save();

    res.json({ msg: 'Purchase order sent', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.acknowledgePO = async (req, res) => {
  try {
    const { supplierNotes, expectedDate } = req.body;
    const po = await PurchaseOrder.findById(req.params.id);

    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    if (!['sent', 'draft'].includes(po.status)) {
      return res.status(400).json({ msg: 'Order must be sent before acknowledging' });
    }

    po.status = 'acknowledged';
    po.acknowledgedBy = req.user.id;
    po.acknowledgedAt = new Date();
    po.supplierNotes = supplierNotes;
    if (expectedDate) po.expectedDate = new Date(expectedDate);
    await po.save();

    res.json({ msg: 'Purchase order acknowledged', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.confirmPO = async (req, res) => {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    if (po.status !== 'acknowledged') {
      return res.status(400).json({ msg: 'Order must be acknowledged before confirming' });
    }

    po.status = 'confirmed';
    await po.save();

    res.json({ msg: 'Purchase order confirmed', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.receivePO = async (req, res) => {
  try {
    const { receivedItems, receiveNotes } = req.body;
    const po = await PurchaseOrder.findById(req.params.id).populate('locationId');

    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    if (!['confirmed', 'acknowledged', 'partial'].includes(po.status)) {
      return res.status(400).json({ msg: 'Order must be confirmed before receiving' });
    }

    let allReceived = true;
    const updates = receivedItems || po.items.map(i => ({ itemId: i.itemId, quantity: i.quantity }));

    for (const received of updates) {
      const poItem = po.items.find(i => i.itemId.toString() === received.itemId);
      if (!poItem) continue;

      const receivedQty = received.quantity || poItem.quantity;
      const remainingQty = poItem.quantity - poItem.receivedQuantity;
      const actualQty = Math.min(receivedQty, remainingQty);

      if (actualQty > 0) {
        for (let i = 0; i < actualQty; i++) {
          const newItem = await Item.create({
            name: poItem.name,
            size: poItem.size,
            price: Math.round(poItem.unitPrice * (1 + (poItem.vatRate || 16) / 100) * 100) / 100,
            location: po.locationId._id,
            status: 'in_stock',
            sku: `PO-${po.poNumber}-${poItem._id}-${Date.now()}-${i}`
          });

          await Log.create({
            action: 'STOCK_ADD',
            itemId: newItem._id,
            userId: req.user.id,
            details: `Received via PO ${po.poNumber}: ${poItem.name} ${poItem.size || ''} @ KES ${newItem.price}`
          });
        }

        poItem.receivedQuantity += actualQty;
      }

      if (poItem.receivedQuantity < poItem.quantity) {
        allReceived = false;
      }
    }

    po.status = allReceived ? 'received' : 'partial';
    if (allReceived) po.receivedAt = new Date();
    po.receivedBy = req.user.id;
    po.receiveNotes = receiveNotes;
    await po.save();

    res.json({ msg: allReceived ? 'Order fully received' : 'Order partially received', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.cancelPO = async (req, res) => {
  try {
    const { reason } = req.body;
    const po = await PurchaseOrder.findById(req.params.id);

    if (!po) {
      return res.status(404).json({ msg: 'Purchase order not found' });
    }

    if (['received', 'cancelled'].includes(po.status)) {
      return res.status(400).json({ msg: 'Cannot cancel order in current status' });
    }

    po.status = 'cancelled';
    po.internalNotes = (po.internalNotes || '') + `\nCancelled: ${reason || 'No reason'}`;
    await po.save();

    res.json({ msg: 'Purchase order cancelled', purchaseOrder: po });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getLowStockReorder = async (req, res) => {
  try {
    const { locationId, threshold = 10 } = req.query;
    const filter = { status: 'in_stock' };
    if (locationId) filter.location = locationId;

    const items = await Item.find(filter).lean();
    const lowStock = items.filter(item => {
      const grouped = items.filter(i => i.name === item.name && i.size === item.size);
      const totalInStock = grouped.filter(i => i.status === 'in_stock').length;
      return totalInStock <= threshold;
    });

    const grouped = {};
    lowStock.forEach(item => {
      const key = `${item.name}||${item.size}`;
      if (!grouped[key]) {
        grouped[key] = { name: item.name, size: item.size, inStock: 0, price: item.price, sku: item.sku };
      }
      grouped[key].inStock++;
    });

    const suppliers = await Supplier.find({ isActive: true, categories: { $in: Object.values(grouped).map(g => g.name) } }).lean();
    const suggestions = Object.values(grouped).map(g => ({
      ...g,
      suggestedQty: Math.max(threshold * 2 - g.inStock, threshold),
      supplier: suppliers.find(s => s.categories.includes(g.name)) || suppliers[0]
    }));

    res.json({ suggestions });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};