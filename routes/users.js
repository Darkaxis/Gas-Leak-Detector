import express, { json } from 'express'; 
import jwt from 'jsonwebtoken';
import monitorServices from '../services/monitorServices.js';
const router = express.Router();
import userServices from '../services/userServices.js';




router.post('/register', (req, res) => {
    //username password and phone number
    const { username, password, phone_number, device_id } = req.body;

    if (!username || !password || !phone_number) {
      return res.status(400).send('Missing parameters');
    }

    userServices.register(username, password, phone_number, device_id)
      .then(() => res.send('User registered'))
      .catch((error) => res.status(500).send('Error registering user'));
});


router.put('/update/number', (req, res) => {
  const { phone_number } = req.body;
  //token is the user id
  const token = req.headers['authorization'];
  const decoded = jwt.decode(token).user;

  if (!phone_number) {
    return res.status(400).send('Missing parameters');
  }

  userServices.changePhoneNumber(decoded, phone_number)
    .then(() => res.send('Phone number updated'))
    .catch((error) => res.status(500).send('Error updating phone number'));
});

router.put('/update/password', (req, res) => {
  const { password } = req.body;
  const token = req.headers['authorization'];
  const decoded = jwt.decode(token).user;

  if (!password) {
    return res.status(400).send('Missing parameters');
  }

  userServices.changePassword(decoded, password)
    .then(() => res.send('Password updated'))
    .catch((error) => res.status(500).send('Error updating password'));
});
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
      return res.status(400).send('Missing parameters');
  }

  try {
      const user = await userServices.login(username, password);
      console.log(user);
      const token = jwt.sign({ user }, process.env.JWT_SECRET);
      const isAdminUser = await userServices.isAdmin(user);
      
      // Return both token and isAdmin status
      res.json({
          token: token,
          isAdmin: isAdminUser
      });
  } catch (error) {
      console.error('Login error:', error);
      res.status(500).send('Error logging in');
  }
});



router.get('/logout', (req, res) => {
    userServices.logout()
      .then(() => res.send('User logged out'))
      .catch((error) => res.status(500).send('Error logging out'));
});

router.get('/profile', async (req, res) => {
    // Get the token from the authorization header
    const token = req.headers['authorization'];
    if (!token) {
      return res.status(400).send('No token provided');
    }
  
    // Decode the token to get the user object
    const decoded = jwt.decode(token.replace('Bearer ', ''));
    const user_id = decoded.user;
  
    if (!user_id) {
      return res.status(400).send('Invalid token');
    }
  
    // Get user profile from user ID
    try {
      const userProfile = await userServices.getUserProfile(user_id);
      res.send(userProfile);
    } catch (error) {
      res.status(500).send('Error getting user profile');
    }
});

export default router;