const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  createSupplier,
  getSuppliers,
  getSupplier,
  updateSupplier,
  deleteSupplier
} = require('../controllers/supplierController');

router.post('/', auth, createSupplier);
router.get('/', auth, getSuppliers);
router.get('/:id', auth, getSupplier);
router.put('/:id', auth, updateSupplier);
router.delete('/:id', auth, deleteSupplier);

module.exports = router;