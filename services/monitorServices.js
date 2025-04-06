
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



  console.log("Data received: Gas level: ", gas_level);
  if (gas_level > 1000) {
  console.log('Gas leak detected! Sending SMS alert...');
  //send SMS alert
  const phone_number = await userServices.getPhoneNumber(device_id);
  console.log('Phone number:', phone_number);
  await semaphore.sendSmsAlert(phone_number);

  
  }
  return db.collection('sensorData').add(data)
    .then((docRef) => {
      console.log('Document written with ID: ', docRef.id);
    })
    .catch((error) => {
      console.error('Error adding document: ', error);
    });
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


async function getDataByDevice(device_id, limit = 20) {
  try {
    // Validate device_id
    if (!device_id) {
      console.error('Invalid device_id:', device_id);
      return [];
    }

    console.log('Querying data for device:', device_id);
    const snapshot = await db.collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .limit(limit)
      .get();

    return snapshot.docs.map(doc => doc.data());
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

export default { 
  saveData, 
  getData, 
  getDataByDevice, 
  getLatestData, 
  getDeviceSettings,
  updateDeviceSettings,
  getAllDevices,
};
