const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { addStock, getAllItems, getGroupedItems, deleteItem } = require('../controllers/itemController');

router.post('/add', auth, addStock);
router.get('/', auth, getAllItems);
router.get('/grouped', auth, getGroupedItems);
router.delete('/:id', auth, deleteItem);

module.exports = router;
