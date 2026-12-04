const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  getInvoices,
  getInvoice,
  getInvoicePdf,
  retryTimsSubmission,
  cancelInvoice
} = require('../controllers/invoiceController');

router.get('/', auth, getInvoices);
router.get('/:id', auth, getInvoice);
router.get('/:id/pdf', auth, getInvoicePdf);
router.post('/:id/retry-tims', auth, retryTimsSubmission);
router.post('/:id/cancel', auth, requireRole('owner'), cancelInvoice);

module.exports = router;