import dotenv from 'dotenv';
import axios from 'axios';

const deviceLocalIp = '192.168.177.3'; // Replace with your device local IP




dotenv.config();

const semaphoreApiKey = process.env.SEMAPHORE_API_KEY;

class Semaphore {
  constructor(maxConcurrent) {
    this.maxConcurrent = maxConcurrent;
    this.currentCount = 0;
    this.queue = [];
  }

  async acquire() {
    if (this.currentCount < this.maxConcurrent) {
      this.currentCount++;
      return Promise.resolve();
    } else {
      return new Promise((resolve) => {
        this.queue.push(resolve);
      });
    }
  }

  release() {
    if (this.queue.length > 0) {
      const resolve = this.queue.shift();
      resolve();
    } else {
      this.currentCount--;
    }
  }
}

const smsSemaphore = new Semaphore(1); // Allow only one SMS to be sent at a time

async function sendSmsAlert(alertPhoneNumber, settings, gasLevel) {
  if (!alertPhoneNumber) {
    console.error('Invalid phone number provided for SMS alert');
    return;
  }
  
  await smsSemaphore.acquire();
  try {
    // Determine message based on settings
    let message = "ALERT: Gas leak detected! Gas level: " + gasLevel + " ppm.";
    
    // Check if settings exist and customize message accordingly
    if (settings) {
      if (settings.valve === true && settings.breaker === true) {
        message += " Gas valve and circuit breaker have been automatically turned OFF for safety.";
      } else if (settings.valve === true) {
        message += " Gas valve has been turned OFF.";
      } else if (settings.breaker === true) {
        message += " Circuit breaker has been turned OFF.";
      } else {
        message += "";
      }
    } else {
      message += " Please check your device status and take necessary precautions.";
    }
    
    const response = await axios.post('https://api.semaphore.co/api/v4/messages', {
      apikey: semaphoreApiKey,
      number: alertPhoneNumber,
      message: message,
      sendername: 'GasLeakSafe'
    });

    const data = await response.json();
    console.log('SMS alert sent to:', alertPhoneNumber, 'Response:', data);
  } catch (error) { 
    console.error('Error sending SMS alert:', error);
  } finally {
    smsSemaphore.release();
  }
}

export default { Semaphore, sendSmsAlert };