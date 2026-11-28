import dotenv from 'dotenv';
import axios from 'axios';

dotenv.config();

class Semaphore {
  constructor(maxConcurrent) {
    this.maxConcurrent = maxConcurrent;
    this.currentCount = 0;
    this.queue = [];
  }

  async acquire() {
    if (this.currentCount < this.maxConcurrent) {
      this.currentCount++;
      return;
    }
    return new Promise((resolve) => {
      this.queue.push(resolve);
    });
  }

  release() {
    if (this.queue.length > 0) {
      const resolve = this.queue.shift();
      resolve();
    } else if (this.currentCount > 0) {
      this.currentCount--;
    }
  }
}

const smsSemaphore = new Semaphore(1);

async function sendSmsAlert(alertPhoneNumber, settings, gasLevel) {
  if (!alertPhoneNumber) {
    console.error('Invalid phone number provided for SMS alert');
    return false;
  }

  const semaphoreApiKey = process.env.SEMAPHORE_API_KEY;
  if (!semaphoreApiKey) {
    console.warn('SEMAPHORE_API_KEY not configured; skipping SMS alert');
    return false;
  }

  await smsSemaphore.acquire();
  try {
    let message = `ALERT: Gas leak detected! Gas level: ${gasLevel} ppm.`;

    if (settings) {
      if (settings.valve === true && settings.breaker === true) {
        message += ' Gas valve and circuit breaker have been automatically turned OFF for safety.';
      } else if (settings.valve === true) {
        message += ' Gas valve has been turned OFF.';
      } else if (settings.breaker === true) {
        message += ' Circuit breaker has been turned OFF.';
      }
    } else {
      message += ' Please check your device status and take necessary precautions.';
    }

    const response = await axios.post('https://api.semaphore.co/api/v4/messages', {
      apikey: semaphoreApiKey,
      number: alertPhoneNumber,
      message,
      sendername: 'GasLeakSafe'
    });

    console.log('SMS alert sent to:', alertPhoneNumber, 'Response:', response.data);
    return true;
  } catch (error) {
    console.error('Error sending SMS alert:', error.response?.data || error.message);
    return false;
  } finally {
    smsSemaphore.release();
  }
}

export default { Semaphore, sendSmsAlert };
