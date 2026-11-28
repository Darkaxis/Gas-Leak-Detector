import { encrypt, decrypt, hashPassword, verifyPassword } from '../utils/encrypt.js';
import db from '../utils/firestoreClient.js';

const CACHE_TTL_MS = 60 * 1000;
const userDevicesCache = new Map();
const devicePhonesCache = new Map();

function normalizeDeviceIds(deviceInput) {
  if (Array.isArray(deviceInput)) {
    return [...new Set(
      deviceInput
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
    )];
  }
  if (typeof deviceInput === 'string' && deviceInput.trim()) {
    return [deviceInput.trim()];
  }
  return [];
}

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(cache, key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function clearCaches() {
  userDevicesCache.clear();
  devicePhonesCache.clear();
}

async function login(username, password) {
  const snapshot = await db.collection('users').where('username', '==', username).limit(1).get();
  if (snapshot.empty) {
    const err = new Error('User not found');
    err.statusCode = 401;
    throw err;
  }

  const doc = snapshot.docs[0];
  const user = doc.data();
  const { valid, needsRehash } = verifyPassword(password, user.password);

  if (!valid) {
    const err = new Error('Invalid credentials');
    err.statusCode = 401;
    throw err;
  }

  // Silently upgrade legacy AES-encrypted passwords to salted scrypt hashes
  if (needsRehash) {
    try {
      await db.collection('users').doc(doc.id).update({
        password: hashPassword(password)
      });
    } catch (upgradeErr) {
      console.warn('Password hash upgrade failed:', upgradeErr.message);
    }
  }

  return doc.id;
}

async function logout() {
  return;
}

async function register(username, password, phone_number, device_id) {
  const snapshot = await db.collection('users').where('username', '==', username).limit(1).get();
  if (!snapshot.empty) {
    const err = new Error('Username already exists');
    err.statusCode = 409;
    throw err;
  }

  const device_ids = normalizeDeviceIds(device_id);
  const data = {
    username: username.trim(),
    password: hashPassword(password),
    phone_number: encrypt(phone_number),
    device_ids
  };

  const docRef = await db.collection('users').add(data);
  for (const id of device_ids) {
    devicePhonesCache.delete(id);
  }
  console.log('Document written with ID:', docRef.id);
  return docRef.id;
}

async function getDevices(user_id) {
  if (!user_id) return [];

  const cached = getCached(userDevicesCache, user_id);
  if (cached !== null) {
    return [...cached];
  }

  const doc = await db.collection('users').doc(user_id).get();
  if (!doc.exists) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const userData = doc.data();
  const devices = normalizeDeviceIds(userData.device_ids);
  setCached(userDevicesCache, user_id, devices);
  return [...devices];
}

async function addDevice(user_id, device_id) {
  const cleanedId = typeof device_id === 'string' ? device_id.trim() : '';
  if (!cleanedId) {
    const err = new Error('Device ID is required');
    err.statusCode = 400;
    throw err;
  }

  const userRef = db.collection('users').doc(user_id);
  const doc = await userRef.get();
  if (!doc.exists) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const currentDevices = normalizeDeviceIds(doc.data().device_ids);
  if (!currentDevices.includes(cleanedId)) {
    currentDevices.push(cleanedId);
    await userRef.update({ device_ids: currentDevices });
  }

  setCached(userDevicesCache, user_id, currentDevices);
  devicePhonesCache.delete(cleanedId);
  return currentDevices;
}

async function removeDevice(user_id, device_id) {
  const cleanedId = typeof device_id === 'string' ? device_id.trim() : '';
  if (!cleanedId) {
    const err = new Error('Device ID is required');
    err.statusCode = 400;
    throw err;
  }

  const userRef = db.collection('users').doc(user_id);
  const doc = await userRef.get();
  if (!doc.exists) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const currentDevices = normalizeDeviceIds(doc.data().device_ids);
  const updatedDevices = currentDevices.filter((id) => id !== cleanedId);
  await userRef.update({ device_ids: updatedDevices });

  setCached(userDevicesCache, user_id, updatedDevices);
  devicePhonesCache.delete(cleanedId);
  return updatedDevices;
}

async function getUserInfo(id) {
  const doc = await db.collection('users').doc(id).get();
  if (!doc.exists) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  const userData = doc.data();
  return {
    username: userData.username,
    phone_number: decrypt(userData.phone_number)
  };
}

async function changePassword(user_id, newPassword) {
  try {
    const userRef = db.collection('users').doc(user_id);
    const user = await userRef.get();
    if (!user.exists) {
      throw new Error('User not found');
    }

    await userRef.update({
      password: hashPassword(newPassword)
    });
  } catch (error) {
    console.error('Error changing password:', error);
    throw new Error('Error changing password');
  }
}

async function changePhoneNumber(user_id, newPhoneNumber) {
  try {
    const userRef = db.collection('users').doc(user_id);
    const user = await userRef.get();
    if (!user.exists) {
      throw new Error('User not found');
    }

    await userRef.update({
      phone_number: encrypt(newPhoneNumber)
    });

    const devices = normalizeDeviceIds(user.data().device_ids);
    for (const id of devices) {
      devicePhonesCache.delete(id);
    }
  } catch (error) {
    console.error('Error changing phone number:', error);
    throw new Error('Error changing phone number');
  }
}

async function getPhoneNumber(device_id) {
  try {
    if (!device_id) {
      return [];
    }

    const cached = getCached(devicePhonesCache, device_id);
    if (cached !== null) {
      return [...cached];
    }

    const snapshot = await db
      .collection('users')
      .where('device_ids', 'array-contains', device_id)
      .get();

    if (snapshot.empty) {
      setCached(devicePhonesCache, device_id, []);
      return [];
    }

    const phoneNumbers = [];
    snapshot.forEach((doc) => {
      const userData = doc.data();
      if (userData.phone_number) {
        phoneNumbers.push(decrypt(userData.phone_number));
      }
    });

    setCached(devicePhonesCache, device_id, phoneNumbers);
    return [...phoneNumbers];
  } catch (error) {
    console.error('Error getting phone numbers:', error);
    throw new Error('Error getting phone numbers');
  }
}

async function getUserProfile(user_id) {
  try {
    const userRef = db.collection('users').doc(user_id);
    const user = await userRef.get();
    if (!user.exists) {
      throw new Error('User not found');
    }

    const userData = user.data();
    const device_ids = normalizeDeviceIds(userData.device_ids);
    setCached(userDevicesCache, user_id, device_ids);

    return {
      username: userData.username,
      phone_number: decrypt(userData.phone_number),
      device_ids
    };
  } catch (error) {
    console.error('Error getting user profile:', error);
    throw new Error('Error getting user profile');
  }
}

async function getUserByDevice(device_id) {
  try {
    const snapshot = await db
      .collection('users')
      .where('device_ids', 'array-contains', device_id)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return null;
    }
    return snapshot.docs[0].data();
  } catch (error) {
    console.error('Error getting user by device ID:', error);
    throw new Error('Error getting user by device ID');
  }
}

export default {
  getUserByDevice,
  getPhoneNumber,
  getDevices,
  addDevice,
  removeDevice,
  register,
  login,
  logout,
  changePhoneNumber,
  changePassword,
  getUserInfo,
  getUserProfile,
  clearCaches
};
