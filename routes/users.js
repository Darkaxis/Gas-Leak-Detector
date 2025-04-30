import express, { json } from 'express'; 
import jwt from 'jsonwebtoken';
import monitorServices from '../services/monitorServices.js';
const router = express.Router();
import userServices from '../services/userServices.js';


const isAdmin = async (req, res, next) => {
  
  const token = req.headers['authorization'];
  console.log(token);
  if (!token) {
    return res.status(401).send('No token provided');
  }

  try {
    const decoded = jwt.decode(token.replace('Bearer ', ''));
    const user_id = decoded.user;
    const isAdminUser = await userServices.isAdmin(user_id);
    
    if (!isAdminUser) {
      return res.status(403).send('Access denied');
    }
    next();
  } catch (error) {
    return res.status(401).send('Invalid token');
  }
};

// Admin Routes
router.get('/admin/devices/status', isAdmin, async (req, res) => {
  try {
    const devices = await monitorServices.getAllDevices();
    const deviceStatus = await Promise.all(
      devices.filter(device => device && device.device_id).map(async (device) => {
        const latestData = await monitorServices.getLatestData(device.device_id);
        const username = await userServices.getUserByDevice(device.device_id);
        const settings = await monitorServices.getDeviceSettings(device.device_id);
        return {
          device_id: device.device_id,
          username: username.username.toString(),
          latest_reading: latestData,
          settings: settings,
          status: latestData ? (latestData.gas_level > 1000 ? 'ALERT' : 'NORMAL') : 'NO_DATA'
        };
      })
    );
   
    res.json(deviceStatus);
  } catch (error) {
    console.error('Error getting device status:', error);
    res.status(500).send('Error getting device status');
  }
});

router.get('/admin/leaks', isAdmin, async (req, res) => {
  try {
    const devices = await monitorServices.getAllDevices();
    
    // Find the usernames for each device id
    const leakHistory = await Promise.all(
      devices.filter(device => device && device.device_id).map(async (device) => {
        const data = await monitorServices.getDataByDevice(device.device_id, 100);
        const username = await userServices.getUserByDevice(device.device_id);
        const leaks = data.filter(reading => {
          // Make sure to parse gas_level to a number for comparison
          const gasLevel = parseInt(reading.gas_level);
          return !isNaN(gasLevel) && gasLevel >= 1000;
        });
        
        // Get most recent leak date if available
        const latestLeakDate = leaks.length > 0 ? leaks[0].date : null;
        
        return {
          device_id: device.device_id,
          username: username?.username?.toString() || 'Unknown',
          leak_count: leaks.length,
          leak_date: latestLeakDate,
          // leaks: leaks.map(leak => ({
          //   date: leak.date,
          //   gas_level: leak.gas_level,
          //   formatted_date: new Date(leak.date).toLocaleString()
          // }))
        };
      })
    );
    
    res.json(leakHistory);
  } catch (error) {
    console.error('Error getting leak history:', error);
    res.status(500).send('Error getting leak history');
  }
});

router.get('/admin/stats', isAdmin, async (req, res) => {
  try {
    const devices = await monitorServices.getAllDevices();
    const stats = {
      total_devices: devices.length,
      active_devices: 0,
      devices_in_alert: 0,
      total_leaks_24h: 0
    };

    await Promise.all(
      devices.map(async (device) => {
        const latestData = await monitorServices.getLatestData(device.device_id);
        if (latestData) {
          stats.active_devices++;
          if (latestData.gas_level > 1000) {
            stats.devices_in_alert++;
          }
        }
      })
    );

    res.json(stats);
  } catch (error) {
    console.error('Error getting statistics:', error);
    res.status(500).send('Error getting statistics');
  }
});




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