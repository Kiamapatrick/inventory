const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

exports.register = async (req, res) => {
  try {
    const { username, password } = req.body;

    const existing = await User.findOne({ username });
    if (existing) return res.status(400).json({ msg: 'Username already exists' });

    const userCount = await User.countDocuments();
    let userRole;
    let userId = req.user?.id;

    if (userCount === 0) {
      userRole = 'owner';
    } else {
      if (!req.user || req.user.role !== 'owner') {
        return res.status(403).json({ msg: 'Only owners can create users' });
      }
      userRole = 'staff';
    }

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ username, password: hashed, role: userRole });

    // If owner creating staff, don't return a token that would overwrite their session
    if (userCount > 0 && req.user?.role === 'owner') {
      return res.json({ msg: 'Staff user created', user: { id: user._id, username: user.username, role: user.role } });
    }

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({ token, user: { id: user._id, username: user.username, role: user.role } });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.getStatus = async (req, res) => {
  try {
    const userCount = await User.countDocuments();
    res.json({ hasUsers: userCount > 0 });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ msg: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ msg: 'Invalid credentials' });

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({ token, user: { id: user._id, username: user.username, role: user.role } });
  } catch (err) {
    res.status(500).json({ msg: 'Server error', error: err.message });
  }
};
