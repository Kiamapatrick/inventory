const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const { addStock, getAllItems, getGroupedItems, deleteItem } = require('../controllers/itemController');

router.post('/add', auth, requireRole('owner'), addStock);
router.get('/', auth, getAllItems);
router.get('/grouped', auth, getGroupedItems);
router.delete('/:id', auth, requireRole('owner'), deleteItem);

module.exports = router;
