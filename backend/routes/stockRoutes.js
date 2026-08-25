const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { summary, stockCheck } = require('../controllers/stockController');

router.get('/summary', auth, summary);
router.post('/check', auth, stockCheck);

module.exports = router;
