const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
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

router.post('/', auth, requireRole('owner'), createPO);
router.get('/', auth, getPOs);
router.get('/reorder-suggestions', auth, getLowStockReorder);
router.get('/:id', auth, getPO);
router.post('/:id/send', auth, requireRole('owner'), sendPO);
router.post('/:id/acknowledge', auth, requireRole('owner'), acknowledgePO);
router.post('/:id/confirm', auth, requireRole('owner'), confirmPO);
router.post('/:id/receive', auth, receivePO);
router.post('/:id/cancel', auth, requireRole('owner'), cancelPO);

module.exports = router;