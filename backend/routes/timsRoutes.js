const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  getTimsStatus,
  pairDevice,
  submitInvoice,
  verifySubmission,
  getZReport,
  getFailedSubmissions,
  retryFailedSubmission
} = require('../controllers/timsController');

router.get('/status', auth, getTimsStatus);
router.post('/pair', auth, pairDevice);
router.post('/invoice/:id/submit', auth, submitInvoice);
router.get('/verify/:timsInvoiceNumber', auth, verifySubmission);
router.get('/z-report', auth, getZReport);
router.get('/failed', auth, getFailedSubmissions);
router.post('/retry/:id', auth, retryFailedSubmission);

module.exports = router;