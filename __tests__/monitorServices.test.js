import monitorServices from '../services/monitorServices.js';
import userServices from '../services/userServices.js';


describe('User Services', () => {
  let testUserId;
  const testUsername = 'testuser_' + Date.now();
  const testPassword = 'testpass';
  const testPhone = '+639164225816';
  const testDeviceIds = ['DEV-TEST-1', 'DEV-TEST-2'];

  it('should register a new user', async () => {
    await userServices.register(testUsername, testPassword, testPhone, testDeviceIds);
    // Try to login to get the user ID
    testUserId = await userServices.login(testUsername, testPassword);
    expect(testUserId).toBeDefined();
  });

  it('should get devices for the user', async () => {
    const devices = await userServices.getDevices(testUserId);
    expect(Array.isArray(devices)).toBe(true);
    expect(devices).toEqual(expect.arrayContaining(testDeviceIds));
  });

  it('should get user profile', async () => {
    const profile = await userServices.getUserProfile(testUserId);
    expect(profile.username).toBe(testUsername);
    expect(profile.device_ids).toEqual(expect.arrayContaining(testDeviceIds));
  });

  it('should get phone numbers by device', async () => {
    const numbers = await userServices.getPhoneNumber(testDeviceIds[0]);
    expect(numbers).toContain(testPhone);
  });

  it('should change password', async () => {
    await userServices.changePassword(testUserId, 'newpass');
    // Should be able to login with new password
    const userId = await userServices.login(testUsername, 'newpass');
    expect(userId).toBe(testUserId);
  });

  it('should change phone number', async () => {
    await userServices.changePhoneNumber(testUserId, '09280816579');
    const profile = await userServices.getUserProfile(testUserId);
    expect(profile.phone_number).toBe('09280816579');
  });
});


describe('Monitor Services', () => {
  const testDeviceId = 'DEV-TEST-1';
  const testSettings = { valve: false, breaker: true };

  it('should create and fetch default device settings', async () => {
    const settings = await monitorServices.getDeviceSettings(testDeviceId);
    expect(settings).toHaveProperty('device_id', testDeviceId);
    expect(settings).toHaveProperty('valve');
    expect(settings).toHaveProperty('breaker');
  });

  it('should update device settings', async () => {
    await monitorServices.updateDeviceSettings(testDeviceId, testSettings);
    const updated = await monitorServices.getDeviceSettings(testDeviceId);
    expect(updated.valve).toBe(false);
    expect(updated.breaker).toBe(true);
  });

  it('should update settings for multiple devices', async () => {
    const deviceIds = [testDeviceId, 'TEST-DEVICE-002'];
    await monitorServices.updateSettingsForDevices(deviceIds, { valve: true, breaker: false });
    for (const id of deviceIds) {
      const settings = await monitorServices.getDeviceSettings(id);
      expect(settings.valve).toBe(true);
      expect(settings.breaker).toBe(false);
    }
  });

  it('should save data and trigger alarm if gas level is high', async () => {
    const result = await monitorServices.saveData(new Date().toISOString(), testDeviceId, 1500);
    expect(result).toHaveProperty('alarmTriggered', true);
  });

  it('should save data and not trigger alarm if gas level is low', async () => {
    const result = await monitorServices.saveData(new Date().toISOString(), testDeviceId, 500);
    expect(result).toHaveProperty('alarmTriggered', false);
  });

  it('should get all devices', async () => {
    const devices = await monitorServices.getAllDevices();
    expect(Array.isArray(devices)).toBe(true);
  });

  it('should save sensor data and fetch it by device', async () => {
    const now = new Date().toISOString();
    const gasLevel = 800;
    // Save data
    await monitorServices.saveData(now, testDeviceId, gasLevel);

    // Fetch data for this device
    const dataArr = await monitorServices.getDataByDevice(testDeviceId, 5);
    expect(Array.isArray(dataArr)).toBe(true);
    // Should contain at least one entry with the correct device_id and gas_level
    const found = dataArr.some(
      d => d.device_id === testDeviceId && parseInt(d.gas_level) === gasLevel
    );
    expect(found).toBe(true);
  });

  it('should fetch all sensor data', async () => {
    const allData = await monitorServices.getData();
    expect(Array.isArray(allData)).toBe(true);
    // Optionally check that at least one entry has a device_id
    if (allData.length > 0) {
      expect(allData[0]).toHaveProperty('device_id');
    }
  });
});