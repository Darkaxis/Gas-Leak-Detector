
import {encrypt, decrypt} from '../utils/encrypt.js';
import db  from '../utils/firestoreClient.js';


function login(username, password) {
    return db.collection('users').where('username', '==', username).get()
    .then((snapshot) => {
        if (snapshot.empty) {
            throw new Error('User not found');
        }
        
        const user = snapshot.docs[0].data();
        user.isAdmin = snapshot.docs[0].data().isAdmin || false;
        // Decrypt the password
        const decryptedPassword = decrypt(user.password);

        if (decryptedPassword !== password) {
            throw new Error('Invalid credentials');
        }

        //return user id
        return snapshot.docs[0].id;
    })
    .catch((error) => {
        throw error;
    });
}


function logout() {
    return;
}

async function register(username, password, phone_number, device_id) {
    // Encrypt the user data

    //check if username exists
    const snapshot = await db.collection('users').where('username', '==', username).get();
    if (!snapshot.empty) {
        throw new Error('Username already exists');
    }
    
    const data = {
      username: username,
      password: encrypt(password),
      phone_number: encrypt(phone_number),
      device_id: device_id,
      isAdmin: false
    };
    return db.collection('users').add(data)
    .then((docRef) => {
      console.log('Document written with ID: ', docRef.id);
    })
    .catch((error) => {
      console.error('Error adding document: ', error);
    });
}


function getDevices(user_id) {
    return db.collection('users').doc(user_id).get()
        .then((doc) => {
            if (!doc.exists) {
                throw new Error('User not found');
            }
            const userData = doc.data();
            
           return userData.device_id;
            
        })
        .catch((error) => {
            console.error('Error getting devices: ', error);
        });
}

function getUserInfo(id) {
    db.collection('users').doc(id).get()
      //decrypt the data
    .then((doc) => {
        if (!doc.exists) {
            throw new Error('User not found');
        }
        const userData = doc.data();
        return {
            username: decrypt(userData.username),
            phone_number: decrypt(userData.phone_number)
        };

    })
  
  }
async function changePassword(user_id, newPassword) {
    try {
      const userRef = db.collection('users').doc(user_id);
      const user = await userRef.get();
      if (!user.exists) {
        throw new Error('User not found');
      }
  
      await userRef.update({
        password: encrypt(newPassword)
      });
    } catch (error) {
      console.error('Error changing password: ', error);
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
    } catch (error) {
      console.error('Error changing phone number: ', error);
      throw new Error('Error changing phone number');
    }
}

async function getPhoneNumber(device_id) {
  try {
    if (!device_id) {
      console.log('Invalid device_id provided');
      return [];
    }

    const snapshot = await db.collection('users').where('device_id', '==', device_id).get();
    
    if (snapshot.empty) {
      console.log(`No users found with device_id: ${device_id}`);
      return [];
    }
    
    const phoneNumbers = [];
    
    snapshot.forEach(doc => {
      const userData = doc.data();
      if (userData.phone_number) {
        phoneNumbers.push(decrypt(userData.phone_number));
      }
    });

    console.log(`Found ${phoneNumbers.length} phone numbers for device: ${device_id}`);
    return phoneNumbers;
  } catch (error) {
    console.error('Error getting phone numbers: ', error);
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
      console.log(decrypt(userData.username),decrypt(userData.phone_number,userData.device_id));
      return {
        username: decrypt(userData.username),
        phone_number: decrypt(userData.phone_number),
        device_id: userData.device_id
        
      };
    } catch (error) {
      console.error('Error getting user profile: ', error);
      throw new Error('Error getting user profile');
    }
  }


    async function isAdmin(user_id) {
    try {
      const userDoc = await db.collection('users').doc(user_id).get();
      if (!userDoc.exists) {
        return false;
      }
      const userData = userDoc.data();
      return userData.isAdmin === true;
    } catch (error) {
      console.error('Error checking admin status:', error);
      return false;
    }
  }
  async function getUserByDevice(device_id) {
    try {
      const snapshot = await db.collection('users').where('device_id', '==', device_id).get();
      if (snapshot.empty) {
        return null;
      }
  
      let user = null;
      snapshot.forEach(doc => {
        user = doc.data();
      });
      return user;
    } catch (error) {
      console.error('Error getting user by device ID:', error);
      throw new Error('Error getting user by device ID');
    }
    
  }
  // Add to exports
  export default {
    getUserByDevice,
    getPhoneNumber,
    getDevices,
    register,
    login, 
    logout,
    changePhoneNumber,
    changePassword,
    getUserInfo,
    getUserProfile,
    isAdmin
  };
