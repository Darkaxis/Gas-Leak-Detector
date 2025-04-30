// filepath: /d:/Capstone/sendDummyData.js
import axios from "axios";

const serverUrl = 'http://localhost:3000/monitor/data';

function sendDummyData() {
  const dummyData = {
    date: new Date().toISOString(),
    device_id: 'DEV-001',
    gas_level: Math.floor(Math.random() * 1000).toString()
  };
  const dummyData2 = {
    date: new Date().toISOString(),
    device_id: 'DEV-002',
    gas_level: Math.floor(Math.random() * 1000).toString()
  };
  const dummyData3 = {
    date: new Date().toISOString(),
    device_id: 'DEV-003',
    gas_level: Math.floor(Math.random() * 1000).toString()
  };
  console.log('Sending dummy data:', dummyData);
  axios.post(serverUrl, dummyData)
    .then(response => {
      console.log('Data sent successfully:', response.data);
    })
    .catch(error => {
      console.error('Error sending data:', error);
    });
  axios.post(serverUrl, dummyData2)
    .then(response => {
      console.log('Data sent successfully:', response.data);
    })
    .catch(error => {
      console.error('Error sending data:', error);
    });
  axios.post(serverUrl, dummyData3)
    .then(response => {
      console.log('Data sent successfully:', response.data);
    })
    .catch(error => {
      console.error('Error sending data:', error);
    });

}
sendDummyData(); // Send dummy data immediately
setInterval(sendDummyData, 3600000);