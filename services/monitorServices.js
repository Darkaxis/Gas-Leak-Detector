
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

  const encryptedData = encrypt(JSON.stringify(data));

  console.log("Data received: Gas level: ", gas_level);
  if (gas_level > 1000) {
  console.log('Gas leak detected! Sending SMS alert...');
  //send SMS alert
  const phone_number = await userServices.getPhoneNumber(device_id);
  console.log('Phone number:', phone_number);
  await semaphore.sendSmsAlert(phone_number);

  
  }

  return db.collection('sensorData').add({ encryptedData })
    .then((docRef) => {
      console.log('Document written with ID: ', docRef.id);
    })
    .catch((error) => {
      console.error('Error adding document: ', error);
    });
}

async function getData() {
  try {
    const snapshot = await db.collection('sensorData').get();
    const data = [];
    snapshot.forEach((doc) => {
      const docData = doc.data();
      const decryptedData = JSON.parse(decrypt(docData.encryptedData));
      data.push(decryptedData);
    });
    return data;
  } catch (error) {
    console.error('Error getting documents: ', error);
    throw new Error('Error getting documents');
  }
}

async function getDataByDevice(device_id, limit) {
  try {
    const snapshot = await db.collection('sensorData').get();
    const data = [];
    snapshot.forEach((doc) => {
      const docData = doc.data();
      const decryptedData = JSON.parse(decrypt(docData.encryptedData));

      if (decryptedData.device_id === device_id) {
        data.push(decryptedData);
      }
    });
    // Sort data by date in descending order before applying limit
    data.sort((a, b) => new Date(b.date) - new Date(a.date));
    return limit ? data.slice(0, limit) : data;
  } catch (error) {
    console.error('Error getting documents: ', error);
    throw new Error('Error getting documents');
  }
}
async function getLatestData(device_id) {
  try {
    const snapshot = await db.collection('sensorData').get();
    let latestData = { date: new Date(0).toISOString() };
    snapshot.forEach((doc) => {
      const docData = doc.data();
      const decryptedData = JSON.parse(decrypt(docData.encryptedData));
      if (decryptedData.device_id === device_id && new Date(decryptedData.date) > new Date(latestData.date)) {
        latestData = decryptedData;
      }
    });
    return latestData;
  } catch (error) {
    console.error('Error getting documents: ', error);
    throw new Error('Error getting documents');
  }
}

export default { saveData, getData , getDataByDevice, getLatestData};