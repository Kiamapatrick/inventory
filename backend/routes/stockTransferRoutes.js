const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  createTransfer,
  getTransfers,
  getTransfer,
  approveTransfer,
  dispatchTransfer,
  receiveTransfer,
  cancelTransfer,
  getPendingTransfers
} = require('../controllers/stockTransferController');

router.post('/', auth, createTransfer);
router.get('/', auth, getTransfers);
router.get('/pending', auth, getPendingTransfers);
router.get('/:id', auth, getTransfer);
router.post('/:id/approve', auth, approveTransfer);
router.post('/:id/dispatch', auth, dispatchTransfer);
router.post('/:id/receive', auth, receiveTransfer);
router.post('/:id/cancel', auth, cancelTransfer);

module.exports = router;