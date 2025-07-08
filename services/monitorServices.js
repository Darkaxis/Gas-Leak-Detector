import dotenv from 'dotenv';
import { encrypt, decrypt } from '../utils/encrypt.js';
import db  from '../utils/firestoreClient.js';
import semaphore from '../utils/semaphore.js';
import userServices from './userServices.js';


// Load environment variables from .env file
dotenv.config();

async function saveData(date, device_id, gas_level) {
  const data = {
    date: new Date(date).toISOString(),
    device_id,
    gas_level
  };
  
  let alarmTriggered = false;

  console.log("Data received: Gas level: ", gas_level);
  if (gas_level > 1000) {
  console.log('Gas leak detected! Sending SMS alert...');
  alarmTriggered = true;
  const phone_number = await userServices.getPhoneNumber(device_id);
  for (let i = 0; i < phone_number.length; i++) {
   const settings = await getDeviceSettings(device_id);
    await semaphore.sendSmsAlert(phone_number[i], settings, gas_level);

  }
  console.log('Phone number:', phone_number);
  
  }
  //save data to Firestore no encryption
  try {
    const encryptedData = JSON.stringify(data);
    await db.collection('sensorData').add({
      encryptedData: encrypt(encryptedData),
      date: data.date,
      device_id: data.device_id,
      gas_level: data.gas_level
    });
  } catch (error) {
    console.error('Error saving data to Firestore:', error);
    throw new Error('Error saving data to Firestore');
  }

   return { alarmTriggered };
}

async function getData() {
  try {
    // Add orderBy and limit to reduce data transfer
    const snapshot = await db.collection('sensorData')
      .orderBy('date', 'desc')
      .limit(100)  // Adjust limit based on your needs
      .get();
      
    return snapshot.docs.map(doc => JSON.parse(decrypt(doc.data().encryptedData)));
  } catch (error) {
    console.error('Error getting documents: ', error);
    throw new Error('Error getting documents');
  }
}
async function getAllData(device_id){

  try {
    // Validate device_id
    if (!device_id) {
      console.error('Invalid device_id:', device_id);
      return null;
    }

    console.log('Getting all data for device:', device_id);
    const snapshot = await db.collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .get();

    if (snapshot.empty) {
      return null;
    }

    return snapshot.docs.map(doc => doc.data());
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  } 




}


async function getDataByDevice(device_id, limit = 24) {
  try {
    if (!device_id) {
      console.error('Invalid device_id:', device_id);
      return [];
    }

    console.log('Querying data for device:', device_id);
    
    // First, get the absolute latest data point regardless of time window
    const latestSnapshot = await db.collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .limit(1)
      .get();
    
    let latestData = null;
    let latestDate = null;
    
    if (!latestSnapshot.empty) {
      latestData = latestSnapshot.docs[0].data();
      latestDate = new Date(latestData.date);
      console.log('Latest data point:', latestData);
    } else {
      console.log('No data found for device:', device_id);
      return [];
    }
    
    // Then get hourly data for the past 24 hours
    const endTime = new Date();
    const startTime = new Date(endTime);
    startTime.setHours(startTime.getHours() - 24);
    
    // Skip the latest data point in our query if it falls within the time window
    let hourlyQuery = db.collection('sensorData')
      .where('device_id', '==', device_id)
      .where('date', '>=', startTime.toISOString())
      .where('date', '<', latestData.date) // Exclude the latest point
      .orderBy('date', 'desc');
      
    const snapshot = await hourlyQuery.get();

    // Prepare result array with latest data as first element
    const result = [latestData];
    
    // Process the rest of the data by hour
    const hourlyStats = {};
    
    snapshot.docs.forEach(doc => {
      const data = doc.data();
      const date = new Date(data.date);
      const hourKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}-${String(date.getHours()).padStart(2, '0')}`;
      
      // Skip if this is the same hour as the latest data
      if (latestDate && 
          latestDate.getFullYear() === date.getFullYear() &&
          latestDate.getMonth() === date.getMonth() &&
          latestDate.getDate() === date.getDate() &&
          latestDate.getHours() === date.getHours()) {
        return;
      }
      
      // Initialize if first reading for this hour
      if (!hourlyStats[hourKey]) {
        hourlyStats[hourKey] = {
          sum: 0,
          count: 0,
          date: data.date,
          device_id: data.device_id
        };
      }
      
      // Add to sum and increment count
      const gasLevel = parseInt(data.gas_level);
      if (!isNaN(gasLevel)) {
        hourlyStats[hourKey].sum += gasLevel;
        hourlyStats[hourKey].count++;
      }
    });

    // Calculate hourly averages and add to result
    Object.keys(hourlyStats).forEach(hourKey => {
      const stats = hourlyStats[hourKey];
      if (stats.count > 0) {
        result.push({
          date: stats.date,
          device_id: stats.device_id,
          gas_level: Math.round(stats.sum / stats.count),
          is_average: true
        });
      }
    });
    
    // Sort by date (newest first), but keep the latest data point as the absolute first
    const latestPoint = result[0];
    const remainingPoints = result.slice(1).sort((a, b) => 
      new Date(b.date) - new Date(a.date)
    );
    
    // Reassemble with latest point first
    const sortedResult = [latestPoint, ...remainingPoints];
    
    // Limit results if needed
    return sortedResult.slice(0, Math.min(sortedResult.length, limit));
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  }
}

async function getLatestData(device_id) {
  try {
    // Validate device_id
    if (!device_id) {
      console.error('Invalid device_id:', device_id);
      return null;
    }

    console.log('Getting latest data for device:', device_id);
    const snapshot = await db.collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .limit(1)
      .get();

    if (snapshot.empty) {
      return null;
    }

    return snapshot.docs[0].data();
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  }
}

async function getAllDevices() {
  try {
    const snapshot = await db.collection('deviceSettings').get();
    if (snapshot.empty) {
      console.log('No devices found');
      return [];
    }

    // Filter out devices with invalid device_ids
    const devices = snapshot.docs
      .map(doc => {
        const data = doc.data();
        return data.device_id ? { device_id: data.device_id } : null;
      })
      .filter(device => device !== null); // Remove null entries

    console.log('Valid devices found:', devices);
    return devices;
  } catch (error) {
    console.error('Error getting devices:', error);
    throw new Error('Error getting devices');
  }
}

async function getDeviceSettings(device_id) {
  try {
    // Create a reference to avoid multiple queries
    const settingsRef = db.collection('deviceSettings').doc(device_id);
    const doc = await settingsRef.get();

    if (!doc.exists) {
      console.log('No settings found for device. Creating default settings...');
      
      const defaultSettings = {
        device_id: device_id,
        valve: true,
        breaker: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      // Use set instead of add to use device_id as document ID
      await settingsRef.set(defaultSettings);
      console.log('Default settings created for device:', device_id);
      
      return defaultSettings;
    }
  
    return doc.data();
  } catch (error) {
    console.error('Error managing device settings: ', error);
    throw new Error('Error managing device settings');
  }
}
async function updateDeviceSettings(device_id, newSettings) {
  try {
    // Use direct document reference instead of query
    const settingsRef = db.collection('deviceSettings').doc(device_id);
    const doc = await settingsRef.get();

    if (!doc.exists) {
      return await getDeviceSettings(device_id);
    }

    await settingsRef.update({
      ...newSettings,
      updated_at: new Date().toISOString()
    });
    
    console.log('Device settings updated successfully!');
  } catch (error) {
    console.error('Error managing device settings: ', error);
    throw new Error('Error managing device settings');
  }
}
async function updateSettingsForDevices(device_ids, newSettings) {
  try {
    const updatePromises = device_ids.map(async (device_id) => {
      const settingsRef = db.collection('deviceSettings').doc(device_id);
      const doc = await settingsRef.get();

      if (!doc.exists) {
        // Create default settings if not exist
        await getDeviceSettings(device_id);
      }

      await settingsRef.update({
        ...newSettings,
        updated_at: new Date().toISOString()
      });
    });

    await Promise.all(updatePromises);
    console.log('Global settings updated for devices:', device_ids);
  } catch (error) {
    console.error('Error updating settings for devices:', error);
    throw new Error('Error updating settings for devices');
  }
}

export default { 
  saveData, 
  getData, 
  getAllData,
  getDataByDevice, 
  getLatestData, 
  getDeviceSettings,
  updateDeviceSettings,
  getAllDevices,
  updateSettingsForDevices
};
