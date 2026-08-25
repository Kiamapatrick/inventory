const StockTransfer = require('../models/StockTransfer');
const Item = require('../models/Item');
const Location = require('../models/Location');
const Log = require('../models/Log');
const crypto = require('crypto');

function generateTransferNumber() {
  return `TRF${new Date().getFullYear()}${String(Date.now()).slice(-6)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

exports.createTransfer = async (req, res) => {
  try {
    const { fromLocation, toLocation, items, notes } = req.body;

    if (!fromLocation || !toLocation || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ msg: 'From location, to location, and items required' });
    }

    if (fromLocation === toLocation) {
      return res.status(400).json({ msg: 'From and to locations cannot be the same' });
    }

    const [fromLoc, toLoc] = await Promise.all([
      Location.findById(fromLocation),
      Location.findById(toLocation)
    ]);

    if (!fromLoc || !toLoc) {
      return res.status(404).json({ msg: 'One or both locations not found' });
    }

    if (!fromLoc.isActive || !toLoc.isActive) {
      return res.status(400).json({ msg: 'Both locations must be active' });
    }

    if (!fromLoc.settings.allowInterLocationTransfer || !toLoc.settings.allowInterLocationTransfer) {
      return res.status(400).json({ msg: 'Inter-location transfers not allowed for one or both locations' });
    }

    const itemIds = items.map(i => i.itemId);
    const dbItems = await Item.find({ _id: { $in: itemIds }, location: fromLocation, status: 'in_stock' });

    if (dbItems.length !== itemIds.length) {
      return res.status(400).json({ msg: 'Some items not available at source location' });
    }

    const transferItems = items.map(reqItem => {
      const dbItem = dbItems.find(i => i._id.toString() === reqItem.itemId);
      return {
        itemId: dbItem._id,
        name: dbItem.name,
        size: dbItem.size,
        quantity: reqItem.quantity || 1,
        sku: dbItem.sku
      };
    });

    const transfer = await StockTransfer.create({
      transferNumber: generateTransferNumber(),
      fromLocation,
      toLocation,
      items: transferItems,
      status: 'draft',
      notes,
      requestedBy: req.user.id
    });

    res.status(201).json({ msg: 'Transfer created', transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getTransfers = async (req, res) => {
  try {
    const { fromLocation, toLocation, status, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (fromLocation) filter.fromLocation = fromLocation;
    if (toLocation) filter.toLocation = toLocation;
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const transfers = await StockTransfer.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('fromLocation', 'name code')
      .populate('toLocation', 'name code')
      .populate('requestedBy', 'username')
      .populate('approvedBy', 'username')
      .populate('dispatchedBy', 'username')
      .populate('receivedBy', 'username');

    const total = await StockTransfer.countDocuments(filter);
    res.json({ transfers, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getTransfer = async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id)
      .populate('fromLocation', 'name code address phone')
      .populate('toLocation', 'name code address phone')
      .populate('requestedBy', 'username')
      .populate('approvedBy', 'username')
      .populate('dispatchedBy', 'username')
      .populate('receivedBy', 'username');

    if (!transfer) {
      return res.status(404).json({ msg: 'Transfer not found' });
    }

    res.json({ transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.approveTransfer = async (req, res) => {
  try {
    const { dispatchNotes } = req.body;
    const transfer = await StockTransfer.findById(req.params.id);

    if (!transfer) {
      return res.status(404).json({ msg: 'Transfer not found' });
    }

    if (transfer.status !== 'draft' && transfer.status !== 'requested') {
      return res.status(400).json({ msg: 'Transfer cannot be approved in current status' });
    }

    transfer.status = transfer.fromLocation.settings.autoApproveTransfers ? 'dispatched' : 'approved';
    transfer.approvedBy = req.user.id;
    transfer.approvedAt = new Date();
    transfer.dispatchNotes = dispatchNotes;
    
    if (transfer.status === 'dispatched') {
      transfer.dispatchedBy = req.user.id;
      transfer.dispatchedAt = new Date();
      await dispatchTransferItems(transfer);
    }

    await transfer.save();
    res.json({ msg: 'Transfer approved', transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.dispatchTransfer = async (req, res) => {
  try {
    const { dispatchNotes } = req.body;
    const transfer = await StockTransfer.findById(req.params.id);

    if (!transfer) {
      return res.status(404).json({ msg: 'Transfer not found' });
    }

    if (transfer.status !== 'approved') {
      return res.status(400).json({ msg: 'Transfer must be approved before dispatch' });
    }

    transfer.status = 'dispatched';
    transfer.dispatchedBy = req.user.id;
    transfer.dispatchedAt = new Date();
    transfer.dispatchNotes = dispatchNotes;
    await transfer.save();

    await dispatchTransferItems(transfer);
    res.json({ msg: 'Transfer dispatched', transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

async function dispatchTransferItems(transfer) {
  const itemIds = transfer.items.map(i => i.itemId);
  
  await Item.updateMany(
    { _id: { $in: itemIds }, location: transfer.fromLocation, status: 'in_stock' },
    { status: 'transferred', location: transfer.toLocation }
  );

  for (const item of transfer.items) {
    await Log.create({
      action: 'STOCK_TRANSFER',
      itemId: item.itemId,
      userId: transfer.dispatchedBy || transfer.requestedBy,
      details: `Transferred ${item.name} ${item.size || ''} (${item.quantity}) from ${transfer.fromLocation} to ${transfer.toLocation}`
    });
  }
}

exports.receiveTransfer = async (req, res) => {
  try {
    const { receiveNotes, receivedItems } = req.body;
    const transfer = await StockTransfer.findById(req.params.id).populate('fromLocation').populate('toLocation');

    if (!transfer) {
      return res.status(404).json({ msg: 'Transfer not found' });
    }

    if (!['dispatched', 'approved'].includes(transfer.status)) {
      return res.status(400).json({ msg: 'Transfer must be dispatched before receiving' });
    }

    let allReceived = true;
    const updates = receivedItems || transfer.items.map(i => ({ itemId: i.itemId, quantity: i.quantity }));

    for (const received of updates) {
      const transferItem = transfer.items.find(i => i.itemId.toString() === received.itemId);
      if (!transferItem) continue;

      const receivedQty = received.quantity || transferItem.quantity;
      if (receivedQty < transferItem.quantity) {
        allReceived = false;
      }

      await Item.updateMany(
        { 
          _id: received.itemId, 
          location: transfer.toLocation,
          status: 'transferred'
        },
        { status: 'in_stock' }
      ).limit(receivedQty);

      await Log.create({
        action: 'STOCK_RECEIVE',
        itemId: received.itemId,
        userId: req.user.id,
        details: `Received ${receivedQty} of ${transferItem.name} ${transferItem.size || ''} from transfer ${transfer.transferNumber}`
      });
    }

    transfer.status = allReceived ? 'received' : 'partial';
    transfer.receivedBy = req.user.id;
    transfer.receivedAt = new Date();
    transfer.receiveNotes = receiveNotes;
    await transfer.save();

    res.json({ msg: allReceived ? 'Transfer fully received' : 'Transfer partially received', transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.cancelTransfer = async (req, res) => {
  try {
    const { reason } = req.body;
    const transfer = await StockTransfer.findById(req.params.id);

    if (!transfer) {
      return res.status(404).json({ msg: 'Transfer not found' });
    }

    if (['received', 'cancelled'].includes(transfer.status)) {
      return res.status(400).json({ msg: 'Cannot cancel transfer in current status' });
    }

    if (transfer.status === 'dispatched') {
      const itemIds = transfer.items.map(i => i.itemId);
      await Item.updateMany(
        { _id: { $in: itemIds }, location: transfer.toLocation, status: 'transferred' },
        { status: 'in_stock', location: transfer.fromLocation }
      );
    }

    transfer.status = 'cancelled';
    transfer.notes = (transfer.notes || '') + `\nCancelled: ${reason || 'No reason'}`;
    await transfer.save();

    res.json({ msg: 'Transfer cancelled', transfer });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getPendingTransfers = async (req, res) => {
  try {
    const { locationId } = req.query;
    const filter = { status: { $in: ['requested', 'approved', 'dispatched'] } };
    
    if (locationId) {
      filter.$or = [{ fromLocation: locationId }, { toLocation: locationId }];
    }

    const transfers = await StockTransfer.find(filter)
      .sort({ createdAt: 1 })
      .populate('fromLocation', 'name code')
      .populate('toLocation', 'name code');

    res.json({ transfers });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};