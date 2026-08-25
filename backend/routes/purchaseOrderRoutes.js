const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  createPO,
  getPOs,
  getPO,
  sendPO,
  acknowledgePO,
  confirmPO,
  receivePO,
  cancelPO,
  getLowStockReorder
} = require('../controllers/purchaseOrderController');

router.post('/', auth, createPO);
router.get('/', auth, getPOs);
router.get('/reorder-suggestions', auth, getLowStockReorder);
router.get('/:id', auth, getPO);
router.post('/:id/send', auth, sendPO);
router.post('/:id/acknowledge', auth, acknowledgePO);
router.post('/:id/confirm', auth, confirmPO);
router.post('/:id/receive', auth, receivePO);
router.post('/:id/cancel', auth, cancelPO);

module.exports = router;