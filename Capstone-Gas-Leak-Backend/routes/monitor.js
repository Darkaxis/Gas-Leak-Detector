import express from 'express';
import monitorService from '../services/monitorServices.js';
import userServices from '../services/userServices.js';
import authMiddleware from '../middleware/user.js';

const router = express.Router();

// ESP32 ingestion endpoint
router.post('/data', async (req, res) => {
  const { device_id, gas_level, date } = req.body;

  if (!device_id || typeof device_id !== 'string' || gas_level === undefined || Number.isNaN(Number(gas_level))) {
    return res.status(400).json({ error: 'Invalid device_id or gas_level' });
  }

  const timestamp = date && !Number.isNaN(new Date(date).getTime())
    ? new Date(date).toISOString()
    : new Date().toISOString();

  try {
    const result = await monitorService.saveData(timestamp, device_id.trim(), Number(gas_level));
    return res.json({
      message: 'Data received',
      alarmTriggered: result.alarmTriggered,
      persisted: result.persisted,
      incident: result.incident
    });
  } catch (error) {
    console.error('Error saving data:', error);
    return res.status(500).send('Error saving data');
  }
});

router.get('/data', authMiddleware, async (req, res) => {
  try {
    const data = await monitorService.getData();
    return res.json(data);
  } catch (error) {
    return res.status(500).send('Error getting data');
  }
});

router.get('/data/device', authMiddleware, async (req, res) => {
  const deviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
  if (!deviceId) {
    return res.status(400).send('Missing device_id');
  }

  try {
    const userDevices = await userServices.getDevices(req.userId);
    if (!userDevices.includes(deviceId)) {
      return res.status(403).send('Access denied to device');
    }

    const data = await monitorService.getDataByDevice(deviceId);
    return res.json(data);
  } catch (error) {
    console.error('Error getting device data:', error);
    return res.status(500).send('Error getting data');
  }
});

router.get('/data/user', authMiddleware, async (req, res) => {
  try {
    const deviceIds = await userServices.getDevices(req.userId);
    if (!deviceIds || deviceIds.length === 0) {
      return res.json([]);
    }

    if (deviceIds.length === 1) {
      const data = await monitorService.getDataByDevice(deviceIds[0]);
      return res.json(data);
    }

    // For multi-device users (e.g. background alert service), return latest reading per device,
    // sorted with highest gas level first so any alerting device is surfaced immediately.
    const latestReadings = (
      await Promise.all(deviceIds.map((id) => monitorService.getLatestData(id)))
    ).filter(Boolean);

    latestReadings.sort((a, b) => {
      if (b.gas_level !== a.gas_level) return b.gas_level - a.gas_level;
      return new Date(b.date) - new Date(a.date);
    });

    return res.json(latestReadings);
  } catch (error) {
    console.error('Error getting user data:', error);
    return res.status(500).send('Error getting data');
  }
});

router.get('/data/latest', authMiddleware, async (req, res) => {
  try {
    const deviceIds = await userServices.getDevices(req.userId);
    if (!deviceIds || deviceIds.length === 0) {
      return res.status(404).send('No devices found for user');
    }

    const requestedId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
    const targetId = requestedId || deviceIds[0];

    if (!deviceIds.includes(targetId)) {
      return res.status(403).send('Access denied to device');
    }

    const data = await monitorService.getLatestData(targetId);
    return res.json(data);
  } catch (error) {
    console.error('Error getting latest data:', error);
    return res.status(500).send('Error getting data');
  }
});

router.get('/devices/status', authMiddleware, async (req, res) => {
  try {
    const deviceIds = await userServices.getDevices(req.userId);
    const statuses = await monitorService.getDevicesStatus(deviceIds);
    return res.json(statuses);
  } catch (error) {
    console.error('Error getting devices status:', error);
    return res.status(500).send('Error getting devices status');
  }
});

router.get('/incidents', authMiddleware, async (req, res) => {
  try {
    const ownedDeviceIds = await userServices.getDevices(req.userId);
    if (!ownedDeviceIds || ownedDeviceIds.length === 0) {
      return res.json([]);
    }

    const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
    const requestedDeviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';

    if (requestedDeviceId) {
      if (!ownedDeviceIds.includes(requestedDeviceId)) {
        return res.status(403).send('Access denied to device');
      }
      const incidents = await monitorService.getLeakIncidents(requestedDeviceId, limit);
      return res.json(incidents);
    }

    const perDeviceLists = await Promise.all(
      ownedDeviceIds.map((id) => monitorService.getLeakIncidents(id, limit))
    );
    const merged = perDeviceLists
      .flat()
      .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
      .slice(0, limit);

    return res.json(merged);
  } catch (error) {
    console.error('Error getting leak incidents:', error);
    return res.status(500).send('Error getting leak incidents');
  }
});

// ESP32 settings polling endpoint (served from in-memory cache)
router.post('/settings', async (req, res) => {
  const device_id = typeof req.body.device_id === 'string' ? req.body.device_id.trim() : '';
  if (!device_id) {
    return res.status(400).send('Missing device_id');
  }

  try {
    const data = await monitorService.getDeviceSettings(device_id);
    return res.json(data);
  } catch (error) {
    return res.status(500).send('Error getting device settings');
  }
});

router.post('/settings/update', authMiddleware, async (req, res) => {
  try {
    const deviceIds = await userServices.getDevices(req.userId);
    if (!deviceIds || deviceIds.length === 0) {
      return res.status(404).send('No devices found for user');
    }

    const targetId =
      typeof req.body.device_id === 'string' && req.body.device_id.trim()
        ? req.body.device_id.trim()
        : deviceIds[0];

    if (!deviceIds.includes(targetId)) {
      return res.status(403).send('Access denied to device');
    }

    const updated = await monitorService.updateDeviceSettings(targetId, req.body);
    return res.json(updated);
  } catch (error) {
    console.error('Error updating device settings:', error);
    return res.status(500).send('Error updating device settings');
  }
});

async function handleGlobalSettingsUpdate(req, res) {
  try {
    const ownedDeviceIds = await userServices.getDevices(req.userId);
    if (!ownedDeviceIds || ownedDeviceIds.length === 0) {
      return res.status(404).send('No devices found for user');
    }

    if (Array.isArray(req.body)) {
      const updates = req.body.filter(
        (item) => item && typeof item.device_id === 'string' && ownedDeviceIds.includes(item.device_id.trim())
      );
      await Promise.all(
        updates.map((item) =>
          monitorService.updateDeviceSettings(item.device_id.trim(), {
            valve: item.valve,
            breaker: item.breaker
          })
        )
      );
    } else {
      await monitorService.updateSettingsForDevices(ownedDeviceIds, req.body);
    }

    return res.send('Global device settings updated for all devices.');
  } catch (error) {
    console.error('Error updating global device settings:', error);
    return res.status(500).send('Error updating global device settings');
  }
}

router.post('/settings/global', authMiddleware, handleGlobalSettingsUpdate);
router.post('/settings/update/global', authMiddleware, handleGlobalSettingsUpdate);

export default router;
