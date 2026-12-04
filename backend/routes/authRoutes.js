const express = require('express');
const router = express.Router();
const { register, login, getStatus } = require('../controllers/authController');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Conditional auth for register: no auth if no users, otherwise require owner
const conditionalAuth = async (req, res, next) => {
  const userCount = await User.countDocuments();
  if (userCount === 0) return next();
  
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ msg: 'No token provided' });
  
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'owner') {
      return res.status(403).json({ msg: 'Only owners can create users' });
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ msg: 'Invalid or expired token' });
  }
};

router.get('/status', getStatus);
router.post('/register', conditionalAuth, register);
router.post('/login', login);

module.exports = router;
