const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { makeSale, getSalesHistory } = require('../controllers/salesController');

router.post('/', auth, makeSale);
router.get('/history', auth, getSalesHistory);

module.exports = router;
