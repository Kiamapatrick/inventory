const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  createCustomer,
  getCustomers,
  getCustomer,
  updateCustomer,
  getCustomerStatement,
  getCustomerBalance
} = require('../controllers/customerController');

router.post('/', auth, createCustomer);
router.get('/', auth, getCustomers);
router.get('/:id', auth, getCustomer);
router.get('/:id/statement', auth, getCustomerStatement);
router.get('/:id/balance', auth, getCustomerBalance);
router.put('/:id', auth, updateCustomer);

module.exports = router;