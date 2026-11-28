import express from 'express';
import jwt from 'jsonwebtoken';
import userServices from '../services/userServices.js';
import authMiddleware from '../middleware/user.js';

const router = express.Router();

router.post('/register', async (req, res) => {
  const { username, password, phone_number, device_id } = req.body;

  if (!username || !password || !phone_number) {
    return res.status(400).send('Missing parameters');
  }

  try {
    await userServices.register(username, password, phone_number, device_id);
    return res.status(201).send('User registered');
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).send(error.message || 'Error registering user');
  }
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).send('Missing parameters');
  }

  try {
    const userId = await userServices.login(username, password);
    const token = jwt.sign({ user: userId }, process.env.JWT_SECRET, {
      expiresIn: '30d'
    });

    return res.json({ token });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('Login error:', error.message);
    return res.status(status).send(status === 401 ? 'Invalid credentials' : 'Error logging in');
  }
});

router.put('/update/number', authMiddleware, async (req, res) => {
  const phone_number = req.body.phone_number || req.body.phoneNumber;

  if (!phone_number) {
    return res.status(400).send('Missing parameters');
  }

  try {
    await userServices.changePhoneNumber(req.userId, phone_number);
    return res.send('Phone number updated');
  } catch (error) {
    return res.status(500).send('Error updating phone number');
  }
});

router.put('/update/password', authMiddleware, async (req, res) => {
  const { password } = req.body;

  if (!password) {
    return res.status(400).send('Missing parameters');
  }

  try {
    await userServices.changePassword(req.userId, password);
    return res.send('Password updated');
  } catch (error) {
    return res.status(500).send('Error updating password');
  }
});

router.get('/logout', authMiddleware, async (req, res) => {
  try {
    await userServices.logout();
    return res.send('User logged out');
  } catch (error) {
    return res.status(500).send('Error logging out');
  }
});

router.get('/profile', authMiddleware, async (req, res) => {
  try {
    const userProfile = await userServices.getUserProfile(req.userId);
    return res.json(userProfile);
  } catch (error) {
    return res.status(500).send('Error getting user profile');
  }
});

router.post('/device/add', authMiddleware, async (req, res) => {
  const { device_id } = req.body;
  if (!device_id || typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).send('Missing device_id');
  }

  try {
    await userServices.addDevice(req.userId, device_id);
    return res.send('Device added');
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).send(error.message || 'Error adding device');
  }
});

router.post('/device/remove', authMiddleware, async (req, res) => {
  const { device_id } = req.body;
  if (!device_id || typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).send('Missing device_id');
  }

  try {
    await userServices.removeDevice(req.userId, device_id);
    return res.send('Device removed');
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).send(error.message || 'Error removing device');
  }
});

export default router;
