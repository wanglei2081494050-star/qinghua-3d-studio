import { DEFAULT_CLOUD_CONFIG, sanitizeRoomCode } from './cloud-config.js';

const IDB_NAME = 'Qinghua3DStudioDB';
const IDB_STORE = 'submissions';
const TOPIC_PREFIX = 'qh3d_studio_v1';

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        store.createIndex('by_room', 'room', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutWork(work) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const getReq = store.get(work.id);
    getReq.onsuccess = () => {
      const existing = getReq.result;
      if (!existing || (work.updatedAt || 0) >= (existing.updatedAt || 0)) {
        store.put(work);
      }
    };
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetRoomWorks(room) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const idx = tx.objectStore(IDB_STORE).index('by_room');
    const req = idx.getAll(IDBKeyRange.only(room));
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbClearRoom(room) {
  const works = await idbGetRoomWorks(room);
  if (works.length === 0) return;
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    for (const w of works) store.delete(w.id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/* ============================================================
 * Cloud DB Adapters (LeanCloud & Supabase / MemFire)
 * ============================================================ */
function isCloudDbEnabled(cfg) {
  if (!cfg || cfg.provider === 'none') return false;
  if (cfg.provider === 'leancloud') {
    return Boolean(cfg.leancloud?.appId && cfg.leancloud?.appKey && cfg.leancloud?.serverUrl);
  }
  if (cfg.provider === 'supabase') {
    return Boolean(cfg.supabase?.url && cfg.supabase?.anonKey);
  }
  return false;
}

async function cloudUpsertWork(cfg, work) {
  if (!isCloudDbEnabled(cfg)) return { skipped: true };

  if (cfg.provider === 'leancloud') {
    const { appId, appKey, serverUrl } = cfg.leancloud;
    const base = serverUrl.replace(/\/+$/, '');
    const headers = {
      'X-LC-Id': appId,
      'X-LC-Key': appKey,
      'Content-Type': 'application/json',
    };
    const where = encodeURIComponent(JSON.stringify({ workId: work.id }));
    const queryRes = await fetch(`${base}/1.1/classes/QinghuaWorks?where=${where}&limit=1`, { headers });
    let existingObjId = null;
    if (queryRes.ok) {
      const qJson = await queryRes.json();
      if (qJson.results && qJson.results[0]) {
        existingObjId = qJson.results[0].objectId;
      }
    }
    const body = JSON.stringify({
      workId: work.id,
      room: work.room,
      seatNo: work.seatNo,
      updatedAtMs: work.updatedAt,
      payload: JSON.stringify(work),
    });
    const url = existingObjId
      ? `${base}/1.1/classes/QinghuaWorks/${existingObjId}`
      : `${base}/1.1/classes/QinghuaWorks`;
    const res = await fetch(url, {
      method: existingObjId ? 'PUT' : 'POST',
      headers,
      body,
    });
    if (!res.ok) throw new Error(`LeanCloud HTTP ${res.status}`);
    return { ok: true };
  }

  if (cfg.provider === 'supabase') {
    const { url, anonKey, table } = cfg.supabase;
    const tbl = table || 'qinghua_works';
    const base = url.replace(/\/+$/, '');
    const res = await fetch(`${base}/rest/v1/${tbl}?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        id: work.id,
        room: work.room,
        seat_no: work.seatNo,
        student_name: work.studentName || '',
        object_id: work.objectId,
        object_name: work.objectName,
        base_color: work.baseColor,
        starred: Boolean(work.starred),
        updated_at: work.updatedAt,
        payload: work,
      }),
    });
    if (!res.ok) throw new Error(`Supabase HTTP ${res.status}`);
    return { ok: true };
  }

  return { skipped: true };
}

async function cloudFetchRoomWorks(cfg, room) {
  if (!isCloudDbEnabled(cfg)) return [];

  if (cfg.provider === 'leancloud') {
    const { appId, appKey, serverUrl } = cfg.leancloud;
    const base = serverUrl.replace(/\/+$/, '');
    const where = encodeURIComponent(JSON.stringify({ room }));
    const res = await fetch(`${base}/1.1/classes/QinghuaWorks?where=${where}&limit=200&order=seatNo`, {
      headers: {
        'X-LC-Id': appId,
        'X-LC-Key': appKey,
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = [];
    for (const row of data.results || []) {
      try {
        const w = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        if (w && w.id) list.push(w);
      } catch {
        // Ignore malformed row
      }
    }
    return list;
  }

  if (cfg.provider === 'supabase') {
    const { url, anonKey, table } = cfg.supabase;
    const tbl = table || 'qinghua_works';
    const base = url.replace(/\/+$/, '');
    const res = await fetch(
      `${base}/rest/v1/${tbl}?room=eq.${encodeURIComponent(room)}&order=seat_no.asc&limit=200`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    const list = [];
    for (const row of rows || []) {
      if (row.payload && row.payload.id) {
        list.push({ ...row.payload, starred: Boolean(row.starred) });
      }
    }
    return list;
  }

  return [];
}

async function cloudClearRoom(cfg, room) {
  if (!isCloudDbEnabled(cfg)) return;

  if (cfg.provider === 'leancloud') {
    const { appId, appKey, serverUrl } = cfg.leancloud;
    const base = serverUrl.replace(/\/+$/, '');
    const headers = { 'X-LC-Id': appId, 'X-LC-Key': appKey };
    const where = encodeURIComponent(JSON.stringify({ room }));
    const res = await fetch(`${base}/1.1/classes/QinghuaWorks?where=${where}&limit=200`, { headers });
    if (!res.ok) return;
    const data = await res.json();
    await Promise.all(
      (data.results || []).map((row) =>
        fetch(`${base}/1.1/classes/QinghuaWorks/${row.objectId}`, { method: 'DELETE', headers })
      )
    );
    return;
  }

  if (cfg.provider === 'supabase') {
    const { url, anonKey, table } = cfg.supabase;
    const tbl = table || 'qinghua_works';
    const base = url.replace(/\/+$/, '');
    await fetch(`${base}/rest/v1/${tbl}?room=eq.${encodeURIComponent(room)}`, {
      method: 'DELETE',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    });
  }
}

export async function testCloudDbConnection(cfg) {
  if (!isCloudDbEnabled(cfg)) {
    return { ok: false, message: '请先填写完整的配置参数' };
  }
  try {
    if (cfg.provider === 'leancloud') {
      const { appId, appKey, serverUrl } = cfg.leancloud;
      const base = serverUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/1.1/classes/QinghuaWorks?limit=1`, {
        headers: { 'X-LC-Id': appId, 'X-LC-Key': appKey },
      });
      if (res.ok || res.status === 404) {
        return { ok: true, message: 'LeanCloud 云数据库连通成功！' };
      }
      return { ok: false, message: `LeanCloud 验证失败 (HTTP ${res.status})` };
    }
    if (cfg.provider === 'supabase') {
      const { url, anonKey, table } = cfg.supabase;
      const tbl = table || 'qinghua_works';
      const base = url.replace(/\/+$/, '');
      const res = await fetch(`${base}/rest/v1/${tbl}?select=id&limit=1`, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
      });
      if (res.ok) {
        return { ok: true, message: 'Supabase / MemFire 数据表连通成功！' };
      }
      if (res.status === 404 || res.status === 400) {
        return { ok: false, message: `连接成功但未找到表 ${tbl}，请先运行建表 SQL` };
      }
      return { ok: false, message: `连接失败 (HTTP ${res.status})` };
    }
  } catch (err) {
    return { ok: false, message: `网络请求失败：${err.message}` };
  }
  return { ok: false, message: '未知配置' };
}

/* ============================================================
 * Unified 3-Layer Sync Engine
 * ============================================================ */
export class ClassroomSyncEngine {
  constructor({ room, cloudCfg, onStatusChange, onWorkReceived, onRoomCleared }) {
    this.room = sanitizeRoomCode(room);
    this.cloudCfg = cloudCfg || { provider: 'none' };
    this.onStatusChange = onStatusChange || (() => {});
    this.onWorkReceived = onWorkReceived || (() => {});
    this.onRoomCleared = onRoomCleared || (() => {});

    this.mqttClient = null;
    this.mqttConnected = false;
    this.builtInApiAvailable = false;
    this._apiProbePromise = null;
    this.brokerIndex = 0;
    this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('qh3d_sync_channel') : null;
    this.disposed = false;

    if (this.bc) {
      this.bc.onmessage = async (ev) => {
        const msg = ev.data;
        if (!msg || msg.room !== this.room) return;
        if (msg.type === 'work' && msg.work) {
          await idbPutWork(msg.work).catch(() => {});
          this.onWorkReceived(msg.work);
        } else if (msg.type === 'clear') {
          await idbClearRoom(this.room).catch(() => {});
          this.onRoomCleared();
        }
      };
    }
  }

  setRoom(newRoom) {
    const clean = sanitizeRoomCode(newRoom);
    if (clean === this.room) return;
    const oldTopic = `${TOPIC_PREFIX}/${this.room}/seat/+`;
    this.room = clean;
    if (this.mqttClient && this.mqttConnected) {
      this.mqttClient.unsubscribe(oldTopic);
      this.mqttClient.subscribe(`${TOPIC_PREFIX}/${this.room}/seat/+`, { qos: 1 });
    }
  }

  setCloudConfig(cfg) {
    this.cloudCfg = cfg || { provider: 'none' };
    this._emitStatus();
  }

  async _ensureApiProbe() {
    if (this._apiProbePromise) return this._apiProbePromise;
    this._apiProbePromise = (async () => {
      try {
        const res = await fetch('api/health', { cache: 'no-store' });
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const data = await res.json();
        if (data && data.ok) {
          this.builtInApiAvailable = true;
          this._emitStatus();
          return true;
        }
      } catch {
        // Pure static hosting without Worker API; silently ignore
      }
      return false;
    })();
    return this._apiProbePromise;
  }

  _emitStatus(extraText) {
    const hasCustomDb = isCloudDbEnabled(this.cloudCfg);
    const hasDb = hasCustomDb || this.builtInApiAvailable;
    this.onStatusChange({
      mqttConnected: this.mqttConnected,
      hasCloudDb: hasDb,
      provider: hasCustomDb ? this.cloudCfg.provider : (this.builtInApiAvailable ? 'cloudflare-d1' : 'none'),
      label: extraText || (
        this.mqttConnected && this.builtInApiAvailable
          ? '实时课堂通道 + 云端永久存储已连接'
          : this.mqttConnected && hasCustomDb
            ? '实时课堂通道 + 永久云库已连接'
            : this.builtInApiAvailable
              ? '云端永久存储已连接'
              : this.mqttConnected
                ? '实时跨设备课堂通道已连接'
                : hasCustomDb
                  ? '永久云数据库已连接'
                  : '正在连接课堂云通道…（本地保存已就绪）'
      ),
    });
  }

  connect() {
    this._emitStatus();
    this._ensureApiProbe();
    if (typeof window.mqtt === 'undefined') {
      if (!this.builtInApiAvailable) {
        this._emitStatus('本地离线模式（未加载网络通道）');
      }
      return;
    }
    this._connectMqttBroker(this.brokerIndex);
  }

  _connectMqttBroker(index) {
    if (this.disposed) return;
    const brokers = DEFAULT_CLOUD_CONFIG.mqttBrokers;
    const url = brokers[index % brokers.length];

    if (this.mqttClient) {
      try { this.mqttClient.end(true); } catch { /* ignore */ }
    }

    const clientId = `qh3d_${Math.random().toString(36).slice(2, 10)}`;
    const client = window.mqtt.connect(url, {
      clientId,
      clean: true,
      connectTimeout: 7000,
      reconnectPeriod: 5000,
    });
    this.mqttClient = client;

    let switchedOnTimeout = false;
    const fallbackTimer = setTimeout(() => {
      if (!this.mqttConnected && !this.disposed && index + 1 < brokers.length) {
        switchedOnTimeout = true;
        this.brokerIndex = index + 1;
        this._connectMqttBroker(this.brokerIndex);
      }
    }, 6500);

    client.on('connect', () => {
      clearTimeout(fallbackTimer);
      this.mqttConnected = true;
      this._emitStatus();
      client.subscribe(`${TOPIC_PREFIX}/${this.room}/seat/+`, { qos: 1 });
    });

    client.on('message', async (_topic, payloadBuf) => {
      const str = payloadBuf ? payloadBuf.toString() : '';
      if (!str) return;
      try {
        const work = JSON.parse(str);
        if (!work || !work.id || work.room !== this.room) return;
        await idbPutWork(work).catch(() => {});
        this.onWorkReceived(work);
      } catch {
        // Ignore non-JSON messages
      }
    });

    client.on('offline', () => {
      this.mqttConnected = false;
      this._emitStatus();
    });

    client.on('error', () => {
      if (!switchedOnTimeout) {
        this.mqttConnected = false;
        this._emitStatus();
      }
    });
  }

  async loadInitialWorks() {
    const map = new Map();
    const mergeList = (list) => {
      for (const w of list) {
        if (!w || !w.id) continue;
        const prev = map.get(w.id);
        if (!prev || (w.updatedAt || 0) >= (prev.updatedAt || 0)) {
          map.set(w.id, w);
        }
      }
    };

    await this._ensureApiProbe();

    const localWorks = await idbGetRoomWorks(this.room).catch(() => []);
    mergeList(localWorks);

    if (isCloudDbEnabled(this.cloudCfg)) {
      const remoteWorks = await cloudFetchRoomWorks(this.cloudCfg, this.room).catch(() => []);
      mergeList(remoteWorks);
      for (const rw of remoteWorks) {
        await idbPutWork(rw).catch(() => {});
      }
    } else if (this.builtInApiAvailable) {
      try {
        const res = await fetch(`api/works?room=${encodeURIComponent(this.room)}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const remoteWorks = data?.works || [];
          mergeList(remoteWorks);
          for (const rw of remoteWorks) {
            await idbPutWork(rw).catch(() => {});
          }
        }
      } catch {
        // Ignore network error and keep local cache
      }
    }

    return Array.from(map.values()).sort((a, b) => (a.seatNo || 0) - (b.seatNo || 0));
  }

  async submitWork(work) {
    await this._ensureApiProbe();
    const cleanWork = {
      ...work,
      room: this.room,
      id: `${this.room}__${work.seatNo}`,
      updatedAt: work.updatedAt || Date.now(),
    };

    const results = { local: false, mqtt: false, cloudDb: false };

    // 1. Local IndexedDB + BroadcastChannel
    try {
      await idbPutWork(cleanWork);
      if (this.bc) {
        this.bc.postMessage({ type: 'work', room: this.room, work: cleanWork });
      }
      results.local = true;
    } catch {
      // Ignore
    }

    // 2. Real-time MQTT WebSocket retained message
    if (this.mqttClient && this.mqttConnected) {
      try {
        const topic = `${TOPIC_PREFIX}/${this.room}/seat/${cleanWork.seatNo}`;
        await new Promise((resolve) => {
          this.mqttClient.publish(topic, JSON.stringify(cleanWork), { qos: 1, retain: true }, () => resolve());
        });
        results.mqtt = true;
      } catch {
        // Ignore
      }
    }

    // 3. Permanent Cloud DB (custom config or built-in Cloudflare D1 API)
    if (isCloudDbEnabled(this.cloudCfg)) {
      try {
        const res = await cloudUpsertWork(this.cloudCfg, cleanWork);
        results.cloudDb = Boolean(res.ok);
      } catch {
        // Ignore so local/MQTT still report success
      }
    } else if (this.builtInApiAvailable) {
      try {
        const res = await fetch('api/works', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cleanWork),
        });
        if (res.ok) {
          const data = await res.json();
          results.cloudDb = Boolean(data?.ok);
        }
      } catch {
        // Ignore so local/MQTT still report success
      }
    }

    return { work: cleanWork, results };
  }

  async clearRoomWorks(seatNumbers = []) {
    await this._ensureApiProbe();
    await idbClearRoom(this.room).catch(() => {});
    if (this.bc) {
      this.bc.postMessage({ type: 'clear', room: this.room });
    }
    if (this.mqttClient && this.mqttConnected) {
      const seats = seatNumbers.length > 0
        ? seatNumbers
        : Array.from({ length: DEFAULT_CLOUD_CONFIG.studentCount }, (_, i) => i + 1);
      for (const s of seats) {
        this.mqttClient.publish(`${TOPIC_PREFIX}/${this.room}/seat/${s}`, '', { qos: 0, retain: true });
      }
    }
    if (isCloudDbEnabled(this.cloudCfg)) {
      await cloudClearRoom(this.cloudCfg, this.room).catch(() => {});
    } else if (this.builtInApiAvailable) {
      try {
        await fetch(`api/works?room=${encodeURIComponent(this.room)}`, { method: 'DELETE' });
      } catch {
        // Ignore
      }
    }
  }

  dispose() {
    this.disposed = true;
    if (this.mqttClient) {
      try { this.mqttClient.end(true); } catch { /* ignore */ }
    }
    if (this.bc) {
      this.bc.close();
    }
  }
}
