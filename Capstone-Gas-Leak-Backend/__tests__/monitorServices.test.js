import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.SEMAPHORE_API_KEY = 'test-semaphore-key';

jest.mock('../utils/firestoreClient.js', () => {
  const collections = new Map();
  const stats = { reads: 0, writes: 0 };
  let autoIdCounter = 1;

  const getCollectionMap = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };

  const makeQuery = (collectionName, filters = [], order = null, limitCount = null) => ({
    where(field, op, value) {
      return makeQuery(collectionName, [...filters, { field, op, value }], order, limitCount);
    },
    orderBy(field, direction = 'asc') {
      return makeQuery(collectionName, filters, { field, direction }, limitCount);
    },
    limit(n) {
      return makeQuery(collectionName, filters, order, n);
    },
    async get() {
      const col = getCollectionMap(collectionName);
      let entries = Array.from(col.entries()).map(([id, data]) => ({ id, data: { ...data } }));

      for (const f of filters) {
        entries = entries.filter(({ data }) => {
          const v = data[f.field];
          if (f.op === '==') return v === f.value;
          if (f.op === '>=') return v >= f.value;
          if (f.op === '<') return v < f.value;
          if (f.op === 'array-contains') return Array.isArray(v) && v.includes(f.value);
          return true;
        });
      }

      if (order) {
        entries.sort((a, b) => {
          const av = a.data[order.field];
          const bv = b.data[order.field];
          if (av === bv) return 0;
          const cmp = av < bv ? -1 : 1;
          return order.direction === 'desc' ? -cmp : cmp;
        });
      }

      if (limitCount !== null) {
        entries = entries.slice(0, limitCount);
      }

      stats.reads += Math.max(1, entries.length);
      const docs = entries.map((e) => ({ id: e.id, data: () => ({ ...e.data }) }));
      return {
        empty: docs.length === 0,
        docs,
        forEach(cb) {
          docs.forEach(cb);
        }
      };
    }
  });

  const db = {
    __stats: stats,
    __getCollection: getCollectionMap,
    __reset() {
      collections.clear();
      stats.reads = 0;
      stats.writes = 0;
      autoIdCounter = 1;
    },
    collection(name) {
      return {
        ...makeQuery(name),
        async add(data) {
          const id = `${name}_${autoIdCounter++}`;
          getCollectionMap(name).set(id, { ...data });
          stats.writes++;
          return { id };
        },
        doc(id) {
          return {
            async get() {
              stats.reads++;
              const col = getCollectionMap(name);
              const exists = col.has(id);
              return {
                id,
                exists,
                data: () => (exists ? { ...col.get(id) } : undefined)
              };
            },
            async set(data, opts) {
              stats.writes++;
              const col = getCollectionMap(name);
              if (opts?.merge && col.has(id)) {
                col.set(id, { ...col.get(id), ...data });
              } else {
                col.set(id, { ...data });
              }
            },
            async update(data) {
              stats.writes++;
              const col = getCollectionMap(name);
              if (!col.has(id)) throw new Error('Document not found');
              col.set(id, { ...col.get(id), ...data });
            }
          };
        }
      };
    }
  };

  return { __esModule: true, default: db };
});

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    post: jest.fn(async () => ({ data: [{ message_id: 'msg-1', status: 'Queued' }] }))
  }
}));

import axios from 'axios';
import db from '../utils/firestoreClient.js';
import authMiddleware from '../middleware/user.js';
import userServices from '../services/userServices.js';
import monitorServices from '../services/monitorServices.js';
import { encrypt } from '../utils/encrypt.js';

describe('Auth Middleware', () => {
  const makeRes = () => {
    const res = {};
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    return res;
  };

  it('rejects unsigned or tampered tokens', () => {
    const forgedToken = jwt.sign({ user: 'victim-id' }, 'wrong-secret');
    const req = { headers: { authorization: `Bearer ${forgedToken}` } };
    const res = makeRes();
    const next = jest.fn();

    authMiddleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts valid signed Bearer token and sets req.userId', () => {
    const validToken = jwt.sign({ user: 'user-123' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: `Bearer ${validToken}` } };
    const res = makeRes();
    const next = jest.fn();

    authMiddleware(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.userId).toBe('user-123');
  });
});

describe('User Services', () => {
  beforeEach(() => {
    db.__reset();
    userServices.clearCaches();
    monitorServices.clearCaches();
    axios.post.mockClear();
  });

  it('registers with a single device_id string normalized to an array and hashes password with scrypt', async () => {
    const userId = await userServices.register('alice', 'secret123', '+639164225816', 'DEV-001');
    expect(userId).toBeDefined();

    const stored = db.__getCollection('users').get(userId);
    expect(stored.password.startsWith('scrypt:')).toBe(true);
    expect(stored.device_ids).toEqual(['DEV-001']);

    const loggedInId = await userServices.login('alice', 'secret123');
    expect(loggedInId).toBe(userId);

    const profile = await userServices.getUserProfile(userId);
    expect(profile).toEqual({
      username: 'alice',
      phone_number: '+639164225816',
      device_ids: ['DEV-001']
    });
  });

  it('upgrades legacy AES-encrypted passwords transparently on login', async () => {
    const legacyId = 'legacy_user';
    db.__getCollection('users').set(legacyId, {
      username: 'legacy',
      password: encrypt('oldpass'),
      phone_number: encrypt('+639171234567'),
      device_ids: 'DEV-LEGACY'
    });

    const id = await userServices.login('legacy', 'oldpass');
    expect(id).toBe(legacyId);
    expect(db.__getCollection('users').get(legacyId).password.startsWith('scrypt:')).toBe(true);

    const devices = await userServices.getDevices(legacyId);
    expect(devices).toEqual(['DEV-LEGACY']);
  });

  it('adds and removes devices properly', async () => {
    const userId = await userServices.register('bob', 'pass', '+639171111111', 'DEV-001');
    await userServices.addDevice(userId, 'DEV-002');
    expect(await userServices.getDevices(userId)).toEqual(['DEV-001', 'DEV-002']);

    await userServices.removeDevice(userId, 'DEV-001');
    expect(await userServices.getDevices(userId)).toEqual(['DEV-002']);
  });
});

describe('Monitor Services (Quota Protection & SMS Cooldown)', () => {
  beforeEach(() => {
    db.__reset();
    userServices.clearCaches();
    monitorServices.clearCaches();
    axios.post.mockClear();
  });

  it('throttles steady-state Firestore writes and serves live data from memory', async () => {
    const now = Date.now();
    for (let i = 0; i < 10; i++) {
      await monitorServices.saveData(new Date(now + i * 3000).toISOString(), 'DEV-001', 120 + (i % 5));
    }

    // Only the very first reading should have written to Firestore!
    expect(db.__stats.writes).toBe(1);

    const data = await monitorServices.getDataByDevice('DEV-001', 5);
    expect(data.length).toBe(1);
    expect(data[0].gas_level).toBe(124);

    // Repeated polling incurs 0 additional Firestore reads
    const readsAfterFirst = db.__stats.reads;
    await monitorServices.getDataByDevice('DEV-001', 5);
    await monitorServices.getDataByDevice('DEV-001', 5);
    expect(db.__stats.reads).toBe(readsAfterFirst);
  });

  it('persists immediately on gas spike and enforces SMS cooldown', async () => {
    await userServices.register('carol', 'pass', '+639164225816', 'DEV-001');
    db.__stats.writes = 0;

    const r1 = await monitorServices.saveData(new Date().toISOString(), 'DEV-001', 100);
    expect(r1.persisted).toBe(true);
    expect(r1.alarmTriggered).toBe(false);

    const r2 = await monitorServices.saveData(new Date().toISOString(), 'DEV-001', 1400);
    expect(r2.persisted).toBe(true);
    expect(r2.alarmTriggered).toBe(true);
    expect(r2.smsSent).toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);

    const r3 = await monitorServices.saveData(new Date().toISOString(), 'DEV-001', 1410);
    const r4 = await monitorServices.saveData(new Date().toISOString(), 'DEV-001', 1405);
    expect(r3.persisted).toBe(false);
    expect(r4.persisted).toBe(false);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('caches device settings in memory to eliminate ESP32 polling reads', async () => {
    await monitorServices.getDeviceSettings('DEV-001');
    const readsAfterInit = db.__stats.reads;

    for (let i = 0; i < 20; i++) {
      const s = await monitorServices.getDeviceSettings('DEV-001');
      expect(s.valve).toBe(true);
      expect(s.breaker).toBe(true);
    }
    expect(db.__stats.reads).toBe(readsAfterInit);

    await monitorServices.updateDeviceSettings('DEV-001', { valve: false, breaker: true });
    const updated = await monitorServices.getDeviceSettings('DEV-001');
    expect(updated.valve).toBe(false);
    expect(updated.breaker).toBe(true);
  });

  it('builds device status list matching Android DeviceStatus schema', async () => {
    await monitorServices.saveData(new Date().toISOString(), 'DEV-001', 1250);
    const statuses = await monitorServices.getDevicesStatus(['DEV-001']);
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toMatchObject({
      device_id: 'DEV-001',
      valve: true,
      breaker: true,
      status: 'alert',
      latest_reading: {
        device_id: 'DEV-001',
        gas_level: '1250'
      }
    });
  });

  it('tracks leak incidents with hysteresis using ~2 Firestore writes and caches reads', async () => {
    await userServices.register('dave', 'pass', '+639164225816', 'DEV-001');
    await monitorServices.getDeviceSettings('DEV-001');
    db.__stats.writes = 0;

    const baseTime = Date.now();
    // 1. Leak opens at 1200 PPM -> 1 leakIncidents write + 1 sensorData write
    const openRes = await monitorServices.saveData(new Date(baseTime).toISOString(), 'DEV-001', 1200);
    expect(openRes.incident.action).toBe('opened');
    expect(db.__stats.writes).toBe(2);

    // 2. Ongoing noisy fluctuations within +250 PPM -> 0 Firestore writes!
    await monitorServices.saveData(new Date(baseTime + 3000).toISOString(), 'DEV-001', 1260);
    await monitorServices.saveData(new Date(baseTime + 6000).toISOString(), 'DEV-001', 1190);
    await monitorServices.saveData(new Date(baseTime + 9000).toISOString(), 'DEV-001', 1350);
    // Dip to 920 PPM (still >= 800 hysteresis threshold) -> stays ongoing, 0 writes
    const dipRes = await monitorServices.saveData(new Date(baseTime + 12000).toISOString(), 'DEV-001', 920);
    expect(dipRes.incident.action).toBe('ongoing');

    // Live peak (1350) is reflected immediately via getLeakIncidents with caching
    const activeList = await monitorServices.getLeakIncidents('DEV-001');
    expect(activeList).toHaveLength(1);
    expect(activeList[0].status).toBe('active');
    expect(activeList[0].peak_gas_level).toBe(1350);

    const readsAfterFetch = db.__stats.reads;
    await monitorServices.getLeakIncidents('DEV-001');
    expect(db.__stats.reads).toBe(readsAfterFetch);

    // 3. First reading < 800 PPM -> 'clearing' (waits for 2nd consecutive safe reading)
    const clear1 = await monitorServices.saveData(new Date(baseTime + 15000).toISOString(), 'DEV-001', 400);
    expect(clear1.incident.action).toBe('clearing');

    // 4. Second consecutive reading < 800 PPM -> 'resolved' (1 update write to same incident doc)
    const clear2 = await monitorServices.saveData(new Date(baseTime + 18000).toISOString(), 'DEV-001', 180);
    expect(clear2.incident.action).toBe('resolved');
    expect(clear2.incident.peak_gas_level).toBe(1350);
    expect(clear2.incident.duration_seconds).toBe(18);

    // Only 1 incident document was created in leakIncidents
    expect(db.__getCollection('leakIncidents').size).toBe(1);

    const resolvedList = await monitorServices.getLeakIncidents('DEV-001');
    expect(resolvedList[0]).toMatchObject({
      device_id: 'DEV-001',
      status: 'resolved',
      peak_gas_level: 1350,
      duration_seconds: 18,
      sms_sent: true
    });
  });

  it('keeps high-gas leak readings in device history after levels drop back to normal in the same hour', async () => {
    const t0 = Date.now();
    await monitorServices.saveData(new Date(t0).toISOString(), 'DEV-001', 1500);
    await monitorServices.saveData(new Date(t0 + 5000).toISOString(), 'DEV-001', 150);

    const history = await monitorServices.getDataByDevice('DEV-001', 10);
    expect(history.length).toBeGreaterThanOrEqual(2);
    expect(history[0].gas_level).toBe(150);
    expect(history.some((point) => point.gas_level === 1500)).toBe(true);
  });
});
