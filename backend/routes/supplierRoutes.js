const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  createSupplier,
  getSuppliers,
  getSupplier,
  updateSupplier,
  deleteSupplier
} = require('../controllers/supplierController');

router.post('/', auth, requireRole('owner'), createSupplier);
router.get('/', auth, getSuppliers);
router.get('/:id', auth, getSupplier);
router.put('/:id', auth, requireRole('owner'), updateSupplier);
router.delete('/:id', auth, requireRole('owner'), deleteSupplier);

module.exports = router;