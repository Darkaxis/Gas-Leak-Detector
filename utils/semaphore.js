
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

async function sendSmsAlert(alertPhoneNumber) {
  await smsSemaphore.acquire();
  try {
    const response = await axios.post('https://api.semaphore.co/api/v4/messages', {
      apikey: semaphoreApiKey,
      number: alertPhoneNumber,
      message: "A Gas leak has been detected. Please take necessary precautions. Circuit Breaker and Gas Valve will be automatically turned off",
      sendername: 'GasLeakSafe'
    });

    // const message = {
    //   sender_id: "PhilSMS",
    //   recipient: alertPhoneNumber,
    //   message: "A Gas leak has been detected. Please take necessary precautions. Circuit Breaker and Gas Valve will be automatically turned off."
    // };

   
    // const response = await fetch('https://app.philsms.com/api/v3/sms/send', {
    //   method: 'POST',
    //   headers: {
    //     "Content-Type": "application/json",
    //     "Authorization": `Bearer ${process.env.PHIL_SMS_API_KEY}`
    //   },
    //   body: JSON.stringify(message)
    // });

    const data = await response.json();
    console.log('SMS alert sent to:', alertPhoneNumber, 'Response:', data);
  } catch (error) { 
    console.error('Error sending SMS alert:', error);
  } finally {
    smsSemaphore.release();
  }
}

export default { Semaphore, sendSmsAlert };