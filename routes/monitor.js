import express from 'express';
import jwt from 'jsonwebtoken';
const router = express.Router();
import monitorService from '../services/monitorServices.js';
import userServices from '../services/userServices.js';



router.post('/data', async (req, res) => {
  const { device_id, gas_level } = req.body;
  const date = new Date().toISOString();

  console.log(`Date: ${date}`);
  console.log(`Device ID: ${device_id}`);
  console.log(`Gas Level: ${gas_level}`);

  try {
    const result = await monitorService.saveData(date, device_id, gas_level);
    res.send({
      message: 'Data received',
      alarmTriggered: result.alarmTriggered
    });
  } catch (error) {
    res.status(500).send('Error saving data');
  }
});


router.get('/data', (req, res) => {
    monitorService.getData()
      .then((data) => res.send(data))
      .catch((error) => res.status(500).send('Error getting data'));
  });
  
  router.get('/data/user', async (req, res) => {
    // Get the token from the authorization header
    const token = req.headers['authorization'];

    if (!token) {
      return res.status(400).send('No token provided');
    }
 
      // Decode the token to get the user object
      
      const decoded = jwt.decode(token.replace('Bearer ', ''));
      //convert the decoded object to a string
      const decodedString = JSON.stringify(decoded);
    
      const user_id = decoded.user;
      console.log(`User ID: ${user_id}`);
      if (!user_id) {
        return res.status(400).send('Invalid token');
      }
  
      // Get device ID from user ID
      const device_id = await userServices.getDevices(user_id);
      console.log(`Device ID: ${device_id}`);

      monitorService.getDataByDevice(device_id)
        .then((data) => {
            console.log('Fetched data:', JSON.stringify(data, null, 2));
            res.send(data);
        })
        .catch((error) => {
            console.error('Error:', error);
            res.status(500).send('Error getting data')
        });
    
  });
  router.get('/data/latest', async (req, res) => {
    const token = req.headers['authorization'];
    if (!token) {
      return res.status(400).send('No token provided');
    }
 
      // Decode the token to get the user object
      const decoded = jwt.decode(token);
      const user_id = decoded;
    
      if (!user_id) {
        return res.status(400).send('Invalid token');
      }
  
      // Get device ID from user ID
      const device_id = await userServices.getDevices(user_id);
      console.log(`Device ID: ${device_id}`);
  
    monitorService.getLatestData(device_id)
      .then((data) => res.send(data))
      .catch((error) => res.status(500).send('Error getting data'));
  });

  router.post('/settings', async (req, res) => {
    const device_id = req.body.device_id;
    console.log(req.body);
      console.log(`Device ID: ${device_id}`);
    monitorService.getDeviceSettings(device_id)
      .then((data) => res.send(data))
      .catch((error) => res.status(500).send('Error getting data'));
  });
  router.post('/settings/update', async (req, res) => {
    const token = req.headers['authorization'];

    if (!token) {
      return res.status(400).send('No token provided');
    }
 
      // Decode the token to get the user object
      
      const decoded = jwt.decode(token.replace('Bearer ', ''));
      //convert the decoded object to a string
      const decodedString = JSON.stringify(decoded);
    
      const user_id = decoded.user;
      console.log(`User ID: ${user_id}`);
      if (!user_id) {
        return res.status(400).send('Invalid token');
      }
      // Get device ID from user ID
      const device_id = await userServices.getDevices(user_id);
      console.log(`Device ID: ${device_id}`);
      console.log(`New Settings: ${JSON.stringify(req.body)}`);
    monitorService.updateDeviceSettings(device_id, req.body)
      .then((data) => res.send(data))
      .catch((error) => res.status(500).send('Error getting data'));
  });
  
  export default router;