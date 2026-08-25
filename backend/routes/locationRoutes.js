const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const {
  createLocation,
  getLocations,
  getLocation,
  updateLocation,
  deleteLocation,
  getLocationStock
} = require('../controllers/locationController');

router.post('/', auth, createLocation);
router.get('/', auth, getLocations);
router.get('/:id', auth, getLocation);
router.get('/:id/stock', auth, getLocationStock);
router.put('/:id', auth, updateLocation);
router.delete('/:id', auth, deleteLocation);

module.exports = router;