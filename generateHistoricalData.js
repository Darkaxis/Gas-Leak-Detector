import axios from "axios";

const serverUrl = 'http://localhost:3000/monitor/data';
const DEVICES = ['DEV-001', 'DEV-002', 'DEV-003'];
const HOURS_TO_GENERATE = 24;

// Generate mock data for a specified number of hours
async function generateAndSendHistoricalData() {
  console.log(`Generating ${HOURS_TO_GENERATE} hours of historical data for ${DEVICES.length} devices...`);

  // Start time (24 hours ago)
  const startTime = new Date();
  startTime.setHours(startTime.getHours() - HOURS_TO_GENERATE);
  
  // For each hour
  for (let hour = 0; hour < HOURS_TO_GENERATE; hour++) {
    // Calculate the timestamp for this hour
    const timestamp = new Date(startTime);
    timestamp.setHours(startTime.getHours() + hour);
    const isoTime = timestamp.toISOString();
    
    console.log(`\nSending data for ${timestamp.toLocaleString()}:`);
    
    // For each device
    for (const deviceId of DEVICES) {
      // Occasionally generate high readings to simulate gas leaks (10% chance)
      const isLeak = Math.random() < 0.0;
      const gasLevel = isLeak 
        ? Math.floor(1000 + Math.random() * 500).toString()  // Gas leak (1000-1500)
        : Math.floor(100 + Math.random() * 400).toString();  // Normal reading (100-500)
      
      const data = {
        date: isoTime,
        device_id: deviceId,
        gas_level: gasLevel
      };
      
      try {
        console.log(`  ${deviceId}: Gas level ${gasLevel}${isLeak ? ' (LEAK DETECTED)' : ''}`);
        const response = await axios.post(serverUrl, data);
        console.log(`  ✅ Data sent for ${deviceId}`);
      } catch (error) {
        console.error(`  ❌ Error sending data for ${deviceId}:`, error.message);
      }
    }
  }
  
  console.log("\n✅ Historical data generation complete!");
}

// Execute the function to generate and send historical data
generateAndSendHistoricalData().catch(error => {
  console.error("Failed to generate historical data:", error);
});