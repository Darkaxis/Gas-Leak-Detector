import userServices from './services/userServices.js';

describe('User Services', () => {
  let testUserId;
  const testUsername = 'testuser_' + Date.now();
  const testPassword = 'testpass';
  const testPhone = '09171234567';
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
    await userServices.changePhoneNumber(testUserId, '09998887777');
    const profile = await userServices.getUserProfile(testUserId);
    expect(profile.phone_number).toBe('09998887777');
  });


});