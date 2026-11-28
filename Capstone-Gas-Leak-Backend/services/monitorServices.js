import dotenv from 'dotenv';
import { decrypt } from '../utils/encrypt.js';
import db from '../utils/firestoreClient.js';
import semaphore from '../utils/semaphore.js';
import userServices from './userServices.js';

dotenv.config();

// Firestore quota protection & alert cooldown defaults
const PERSIST_INTERVAL_MS = Number(process.env.PERSIST_INTERVAL_MS) || 10 * 60 * 1000; // 10 minutes
const PERSIST_DELTA_PPM = Number(process.env.PERSIST_DELTA_PPM) || 50;
const HIGH_BAND_PERSIST_DELTA_PPM = Number(process.env.HIGH_BAND_PERSIST_DELTA_PPM) || 250;
const SMS_COOLDOWN_MS = Number(process.env.SMS_COOLDOWN_MS) || 5 * 60 * 1000; // 5 minutes
const HISTORY_CACHE_TTL_MS = Number(process.env.HISTORY_CACHE_TTL_MS) || 60 * 1000; // 1 minute
const INCIDENTS_CACHE_TTL_MS = Number(process.env.INCIDENTS_CACHE_TTL_MS) || 60 * 1000; // 1 minute
const MAX_HISTORY_DOCS_PER_QUERY = 200;

const GAS_MODERATE_THRESHOLD = 500;
const GAS_ALARM_THRESHOLD = 1000;
const INCIDENT_CLEAR_THRESHOLD = 800; // Hysteresis prevents flapping near 1000 PPM
const INCIDENT_CLEAR_READINGS = 2;    // Consecutive readings < 800 PPM to close incident
const INCIDENT_PEAK_FLUSH_DELTA = 250;

// In-memory caches to keep Firestore reads & writes well within free tier limits
const latestReadingsCache = new Map(); // device_id -> { date, device_id, gas_level }
const lastPersistedCache = new Map();  // device_id -> { timestampMs, gas_level, band }
const deviceSettingsCache = new Map(); // device_id -> { device_id, valve, breaker, ... }
const historyCache = new Map();        // device_id -> { expiresAt, points }
const lastSmsSentAt = new Map();       // device_id -> timestampMs
const activeIncidents = new Map();     // device_id -> active incident object
const incidentsCache = new Map();      // device_id -> { expiresAt, incidents }

function getSeverityBand(gasLevel) {
  if (gasLevel >= GAS_ALARM_THRESHOLD) return 'high';
  if (gasLevel >= GAS_MODERATE_THRESHOLD) return 'moderate';
  return 'normal';
}

function parseDocReading(docData) {
  if (docData.device_id !== undefined && docData.gas_level !== undefined && docData.date !== undefined) {
    return {
      date: docData.date,
      device_id: docData.device_id,
      gas_level: Number(docData.gas_level)
    };
  }
  if (docData.encryptedData) {
    const parsed = JSON.parse(decrypt(docData.encryptedData));
    return {
      date: parsed.date,
      device_id: parsed.device_id,
      gas_level: Number(parsed.gas_level)
    };
  }
  return docData;
}

function shouldPersistReading(device_id, gasLevel, timestampMs, forcePersist = false) {
  if (forcePersist) return true;

  // Allow explicit backfilled/historical timestamps (e.g. seed.js)
  if (Date.now() - timestampMs > 60 * 1000) {
    return true;
  }

  const last = lastPersistedCache.get(device_id);
  if (!last) return true;

  const band = getSeverityBand(gasLevel);
  if (band !== last.band) return true;

  // Use wider delta during active high-gas events so sensor jitter doesn't spam writes
  const deltaThreshold = band === 'high' ? HIGH_BAND_PERSIST_DELTA_PPM : PERSIST_DELTA_PPM;
  if (Math.abs(gasLevel - last.gas_level) >= deltaThreshold) return true;

  if (timestampMs - last.timestampMs >= PERSIST_INTERVAL_MS) return true;

  return false;
}

function clearCaches() {
  latestReadingsCache.clear();
  lastPersistedCache.clear();
  deviceSettingsCache.clear();
  historyCache.clear();
  lastSmsSentAt.clear();
  activeIncidents.clear();
  incidentsCache.clear();
}

async function trackLeakIncident(device_id, gasLevel, isoDate, timestampMs, settings, smsSent) {
  // Ignore backfilled historical seed points for live incident tracking
  if (Date.now() - timestampMs > 60 * 1000) {
    return null;
  }

  const current = activeIncidents.get(device_id);

  // 1. Open a new incident (1 Firestore write)
  if (!current) {
    if (gasLevel < GAS_ALARM_THRESHOLD) {
      return null;
    }

    const docPayload = {
      device_id,
      status: 'active',
      started_at: isoDate,
      ended_at: null,
      duration_seconds: 0,
      initial_gas_level: gasLevel,
      peak_gas_level: gasLevel,
      peak_at: isoDate,
      reading_count: 1,
      valve_enabled: Boolean(settings?.valve),
      breaker_enabled: Boolean(settings?.breaker),
      sms_sent: Boolean(smsSent)
    };

    const docRef = await db.collection('leakIncidents').add(docPayload);
    activeIncidents.set(device_id, {
      ...docPayload,
      id: docRef.id,
      last_flushed_peak: gasLevel,
      clear_streak: 0
    });
    incidentsCache.delete(device_id);

    return {
      action: 'opened',
      id: docRef.id,
      peak_gas_level: gasLevel
    };
  }

  // 2. Update ongoing incident in RAM (0 writes unless major peak jump or resolved)
  current.reading_count += 1;
  if (smsSent) {
    current.sms_sent = true;
  }

  if (gasLevel >= INCIDENT_CLEAR_THRESHOLD) {
    current.clear_streak = 0;

    if (gasLevel > current.peak_gas_level) {
      current.peak_gas_level = gasLevel;
      current.peak_at = isoDate;

      if (gasLevel - current.last_flushed_peak >= INCIDENT_PEAK_FLUSH_DELTA) {
        current.last_flushed_peak = gasLevel;
        await db.collection('leakIncidents').doc(current.id).update({
          peak_gas_level: current.peak_gas_level,
          peak_at: current.peak_at,
          reading_count: current.reading_count,
          sms_sent: current.sms_sent
        });
        incidentsCache.delete(device_id);
      }
    }

    return {
      action: 'ongoing',
      id: current.id,
      peak_gas_level: current.peak_gas_level
    };
  }

  // 3. Hysteresis clear check (resolve on N consecutive readings < INCIDENT_CLEAR_THRESHOLD)
  current.clear_streak += 1;
  if (current.clear_streak < INCIDENT_CLEAR_READINGS) {
    return {
      action: 'clearing',
      id: current.id,
      peak_gas_level: current.peak_gas_level
    };
  }

  const startedMs = new Date(current.started_at).getTime();
  const durationSeconds = Math.max(0, Math.round((timestampMs - startedMs) / 1000));

  await db.collection('leakIncidents').doc(current.id).update({
    status: 'resolved',
    ended_at: isoDate,
    duration_seconds: durationSeconds,
    peak_gas_level: current.peak_gas_level,
    peak_at: current.peak_at,
    reading_count: current.reading_count,
    sms_sent: current.sms_sent
  });

  activeIncidents.delete(device_id);
  incidentsCache.delete(device_id);

  return {
    action: 'resolved',
    id: current.id,
    peak_gas_level: current.peak_gas_level,
    duration_seconds: durationSeconds
  };
}

async function saveData(date, device_id, gas_level, options = {}) {
  const numericGasLevel = Number(gas_level);
  if (!device_id || typeof device_id !== 'string' || !Number.isFinite(numericGasLevel)) {
    throw new Error('Invalid device_id or gas_level');
  }

  const parsedDate = date ? new Date(date) : new Date();
  const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const isoDate = validDate.toISOString();
  const timestampMs = validDate.getTime();

  const data = {
    date: isoDate,
    device_id: device_id.trim(),
    gas_level: numericGasLevel
  };

  // Always update in-memory live reading (only if newer than currently cached)
  const existingLive = latestReadingsCache.get(data.device_id);
  if (!existingLive || new Date(existingLive.date).getTime() <= timestampMs) {
    latestReadingsCache.set(data.device_id, data);
  }

  let alarmTriggered = false;
  let smsSent = false;
  let deviceSettings = null;

  if (numericGasLevel >= GAS_ALARM_THRESHOLD) {
    alarmTriggered = true;
    const now = Date.now();
    const lastSent = lastSmsSentAt.get(data.device_id) || 0;

    if (now - lastSent >= SMS_COOLDOWN_MS) {
      lastSmsSentAt.set(data.device_id, now);
      try {
        const [phoneNumbers, settings] = await Promise.all([
          userServices.getPhoneNumber(data.device_id),
          getDeviceSettings(data.device_id)
        ]);
        deviceSettings = settings;
        for (const phone of phoneNumbers) {
          const sent = await semaphore.sendSmsAlert(phone, settings, numericGasLevel);
          if (sent) smsSent = true;
        }
      } catch (alertErr) {
        console.error('Error sending gas leak alert:', alertErr);
      }
    } else if (!activeIncidents.has(data.device_id)) {
      try {
        deviceSettings = await getDeviceSettings(data.device_id);
      } catch (settingsErr) {
        console.error('Error fetching settings for incident:', settingsErr);
      }
    }
  }

  let incident = null;
  try {
    incident = await trackLeakIncident(
      data.device_id,
      numericGasLevel,
      isoDate,
      timestampMs,
      deviceSettings,
      smsSent
    );
  } catch (incidentErr) {
    console.error('Error tracking leak incident:', incidentErr);
  }

  let persisted = false;
  if (shouldPersistReading(data.device_id, numericGasLevel, timestampMs, options.forcePersist)) {
    try {
      await db.collection('sensorData').add(data);
      persisted = true;

      if (Date.now() - timestampMs <= 60 * 1000) {
        lastPersistedCache.set(data.device_id, {
          timestampMs,
          gas_level: numericGasLevel,
          band: getSeverityBand(numericGasLevel)
        });
      }

      historyCache.delete(data.device_id);
    } catch (error) {
      console.error('Error saving data to Firestore:', error);
      throw new Error('Error saving data to Firestore');
    }
  }

  return { alarmTriggered, smsSent, persisted, incident };
}

async function getLeakIncidents(device_id, limit = 20) {
  try {
    if (!device_id || typeof device_id !== 'string') {
      return [];
    }

    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
    const liveActive = activeIncidents.get(device_id);

    const applyLiveActive = (items) => {
      if (!liveActive) return items.slice(0, safeLimit);
      return items
        .map((item) =>
          item.id === liveActive.id
            ? {
                ...item,
                peak_gas_level: liveActive.peak_gas_level,
                peak_at: liveActive.peak_at,
                reading_count: liveActive.reading_count,
                sms_sent: liveActive.sms_sent
              }
            : item
        )
        .slice(0, safeLimit);
    };

    const cached = incidentsCache.get(device_id);
    if (cached && Date.now() < cached.expiresAt) {
      return applyLiveActive(cached.incidents);
    }

    const snapshot = await db
      .collection('leakIncidents')
      .where('device_id', '==', device_id)
      .orderBy('started_at', 'desc')
      .limit(50)
      .get();

    const incidents = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data()
    }));

    incidentsCache.set(device_id, {
      expiresAt: Date.now() + INCIDENTS_CACHE_TTL_MS,
      incidents
    });

    return applyLiveActive(incidents);
  } catch (error) {
    console.error('Error getting leak incidents:', error);
    throw new Error('Error getting leak incidents');
  }
}

async function getData(limit = 100) {
  try {
    const snapshot = await db
      .collection('sensorData')
      .orderBy('date', 'desc')
      .limit(limit)
      .get();

    return snapshot.docs.map((doc) => parseDocReading(doc.data()));
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  }
}

async function getAllData(device_id, limit = MAX_HISTORY_DOCS_PER_QUERY) {
  try {
    if (!device_id) {
      return [];
    }

    const snapshot = await db
      .collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .limit(limit)
      .get();

    if (snapshot.empty) {
      return [];
    }

    return snapshot.docs.map((doc) => parseDocReading(doc.data()));
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  }
}

function buildHourlyHistory(docs, latestData, limit) {
  const latestDate = new Date(latestData.date);
  const hourlyStats = {};
  const alertBuckets = {}; // 5-minute buckets so each distinct leak peak is preserved without flooding

  docs.forEach((raw) => {
    const data = parseDocReading(raw);
    const date = new Date(data.date);
    if (Number.isNaN(date.getTime())) return;

    const gasLevel = Number(data.gas_level);
    if (!Number.isFinite(gasLevel)) return;

    // Skip the exact latest reading already pinned at index 0
    if (data.date === latestData.date && gasLevel === Number(latestData.gas_level)) {
      return;
    }

    // Always preserve high-gas leak readings (even in the same hour as latestData)
    if (gasLevel >= GAS_ALARM_THRESHOLD) {
      const bucket5Min = Math.floor(date.getTime() / (5 * 60 * 1000));
      if (!alertBuckets[bucket5Min] || gasLevel > alertBuckets[bucket5Min].gas_level) {
        alertBuckets[bucket5Min] = {
          date: data.date,
          device_id: data.device_id,
          gas_level: gasLevel,
          is_alert: true
        };
      }
      return;
    }

    // For normal/moderate readings, aggregate previous hours (skip current hour to avoid noise)
    if (
      latestDate.getUTCFullYear() === date.getUTCFullYear() &&
      latestDate.getUTCMonth() === date.getUTCMonth() &&
      latestDate.getUTCDate() === date.getUTCDate() &&
      latestDate.getUTCHours() === date.getUTCHours()
    ) {
      return;
    }

    const hourKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}-${String(date.getUTCHours()).padStart(2, '0')}`;

    if (!hourlyStats[hourKey]) {
      hourlyStats[hourKey] = {
        sum: 0,
        count: 0,
        date: data.date,
        device_id: data.device_id
      };
    }

    hourlyStats[hourKey].sum += gasLevel;
    hourlyStats[hourKey].count++;
  });

  const hourlyPoints = Object.values(hourlyStats)
    .filter((stats) => stats.count > 0)
    .map((stats) => ({
      date: stats.date,
      device_id: stats.device_id,
      gas_level: Math.round(stats.sum / stats.count),
      is_average: true
    }));

  const alertPoints = Object.values(alertBuckets);
  const combinedHistory = [...alertPoints, ...hourlyPoints].sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  );

  return [latestData, ...combinedHistory].slice(0, limit);
}

async function getDataByDevice(device_id, limit = 24) {
  try {
    if (!device_id || typeof device_id !== 'string') {
      return [];
    }

    const liveReading = latestReadingsCache.get(device_id);
    const cachedHistory = historyCache.get(device_id);

    if (cachedHistory && Date.now() < cachedHistory.expiresAt) {
      const points = [...cachedHistory.points];
      if (liveReading) {
        if (points.length === 0 || new Date(liveReading.date) >= new Date(points[0].date)) {
          const replaceHead =
            points.length > 0 &&
            !points[0].is_average &&
            !points[0].is_alert &&
            Number(points[0].gas_level) < GAS_ALARM_THRESHOLD;
          const rest = replaceHead ? points.slice(1) : points;
          return [liveReading, ...rest].slice(0, limit);
        }
      }
      return points.slice(0, limit);
    }

    const startTime = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const snapshot = await db
      .collection('sensorData')
      .where('device_id', '==', device_id)
      .where('date', '>=', startTime.toISOString())
      .orderBy('date', 'desc')
      .limit(MAX_HISTORY_DOCS_PER_QUERY)
      .get();

    const rawDocs = snapshot.docs.map((doc) => doc.data());
    let latestData = liveReading || null;

    if (!latestData && rawDocs.length > 0) {
      latestData = parseDocReading(rawDocs[0]);
    }

    if (!latestData) {
      const latestSnapshot = await db
        .collection('sensorData')
        .where('device_id', '==', device_id)
        .orderBy('date', 'desc')
        .limit(1)
        .get();

      if (latestSnapshot.empty) {
        historyCache.set(device_id, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS, points: [] });
        return [];
      }
      latestData = parseDocReading(latestSnapshot.docs[0].data());
    }

    latestReadingsCache.set(device_id, latestData);
    const computed = buildHourlyHistory(rawDocs, latestData, 24);
    historyCache.set(device_id, {
      expiresAt: Date.now() + HISTORY_CACHE_TTL_MS,
      points: computed
    });

    return computed.slice(0, limit);
  } catch (error) {
    console.error('Error getting documents:', error);
    throw new Error('Error getting documents');
  }
}

async function getLatestData(device_id) {
  try {
    if (!device_id || typeof device_id !== 'string') {
      return null;
    }

    const cached = latestReadingsCache.get(device_id);
    if (cached) {
      return cached;
    }

    const snapshot = await db
      .collection('sensorData')
      .where('device_id', '==', device_id)
      .orderBy('date', 'desc')
      .limit(1)
      .get();

    if (snapshot.empty) {
      return null;
    }

    const latest = parseDocReading(snapshot.docs[0].data());
    latestReadingsCache.set(device_id, latest);
    return latest;
  } catch (error) {
    console.error('Error getting latest document:', error);
    throw new Error('Error getting documents');
  }
}

async function getAllDevices() {
  try {
    const snapshot = await db.collection('deviceSettings').get();
    if (snapshot.empty) {
      return [];
    }

    return snapshot.docs
      .map((doc) => {
        const data = doc.data();
        const id = data.device_id || doc.id;
        return id ? { device_id: id } : null;
      })
      .filter(Boolean);
  } catch (error) {
    console.error('Error getting devices:', error);
    throw new Error('Error getting devices');
  }
}

async function getDeviceSettings(device_id) {
  try {
    if (!device_id || typeof device_id !== 'string') {
      throw new Error('Invalid device_id');
    }

    const cached = deviceSettingsCache.get(device_id);
    if (cached) {
      return cached;
    }

    const settingsRef = db.collection('deviceSettings').doc(device_id);
    const doc = await settingsRef.get();

    if (!doc.exists) {
      const now = new Date().toISOString();
      const defaultSettings = {
        device_id,
        valve: true,
        breaker: true,
        created_at: now,
        updated_at: now
      };

      await settingsRef.set(defaultSettings);
      deviceSettingsCache.set(device_id, defaultSettings);
      return defaultSettings;
    }

    const data = doc.data();
    deviceSettingsCache.set(device_id, data);
    return data;
  } catch (error) {
    console.error('Error managing device settings:', error);
    throw new Error('Error managing device settings');
  }
}

function sanitizeSettingsPayload(newSettings) {
  const sanitized = {};
  if (typeof newSettings?.valve === 'boolean') {
    sanitized.valve = newSettings.valve;
  }
  if (typeof newSettings?.breaker === 'boolean') {
    sanitized.breaker = newSettings.breaker;
  }
  return sanitized;
}

async function updateDeviceSettings(device_id, newSettings) {
  try {
    if (!device_id || typeof device_id !== 'string') {
      throw new Error('Invalid device_id');
    }

    const existing = await getDeviceSettings(device_id);
    const sanitized = sanitizeSettingsPayload(newSettings);
    const updated = {
      ...existing,
      ...sanitized,
      device_id,
      updated_at: new Date().toISOString()
    };

    await db.collection('deviceSettings').doc(device_id).set(updated, { merge: true });
    deviceSettingsCache.set(device_id, updated);
    return updated;
  } catch (error) {
    console.error('Error updating device settings:', error);
    throw new Error('Error managing device settings');
  }
}

async function updateSettingsForDevices(device_ids, newSettings) {
  try {
    return await Promise.all(
      device_ids.map((device_id) => updateDeviceSettings(device_id, newSettings))
    );
  } catch (error) {
    console.error('Error updating settings for devices:', error);
    throw new Error('Error updating settings for devices');
  }
}

async function getDevicesStatus(device_ids) {
  if (!Array.isArray(device_ids) || device_ids.length === 0) {
    return [];
  }

  return Promise.all(
    device_ids.map(async (device_id) => {
      const [settings, latest] = await Promise.all([
        getDeviceSettings(device_id),
        getLatestData(device_id)
      ]);

      const gasLevel = latest ? Number(latest.gas_level) : 0;
      const status = latest
        ? gasLevel >= GAS_ALARM_THRESHOLD
          ? 'alert'
          : gasLevel >= GAS_MODERATE_THRESHOLD
            ? 'warning'
            : 'normal'
        : 'offline';

      return {
        device_id,
        valve: Boolean(settings.valve),
        breaker: Boolean(settings.breaker),
        status,
        latest_reading: latest
          ? {
              date: latest.date,
              device_id: latest.device_id,
              gas_level: String(latest.gas_level)
            }
          : null
      };
    })
  );
}

export default {
  saveData,
  getData,
  getAllData,
  getDataByDevice,
  getLatestData,
  getLeakIncidents,
  getDeviceSettings,
  updateDeviceSettings,
  getAllDevices,
  updateSettingsForDevices,
  getDevicesStatus,
  clearCaches
};
