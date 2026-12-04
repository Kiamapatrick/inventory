const express = require('express');
const router = express.Router();
const auth = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/authMiddleware');
const {
  createLocation,
  getLocations,
  getLocation,
  updateLocation,
  deleteLocation,
  getLocationStock
} = require('../controllers/locationController');

router.post('/', auth, requireRole('owner'), createLocation);
router.get('/', auth, getLocations);
router.get('/:id', auth, getLocation);
router.get('/:id/stock', auth, getLocationStock);
router.put('/:id', auth, requireRole('owner'), updateLocation);
router.delete('/:id', auth, requireRole('owner'), deleteLocation);

module.exports = router;