/**
 * Static cloud database & classroom room configuration.
 * Teachers can also configure LeanCloud or Supabase/MemFire directly in
 * teacher.html without editing any code, and share the generated student link.
 */
export const DEFAULT_CLOUD_CONFIG = {
  defaultRoom: 'QH2026',
  studentCount: 45,
  mqttBrokers: [
    'wss://broker-cn.emqx.io:8084/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
  ],
  provider: 'none', // 'none' | 'leancloud' | 'supabase'
  leancloud: {
    appId: '',
    appKey: '',
    serverUrl: '',
  },
  supabase: {
    url: '',
    anonKey: '',
    table: 'qinghua_works',
  },
};

const STORAGE_DB_KEY = 'qh3d_cloud_cfg_v1';
const STORAGE_ROOM_KEY = 'qh3d_room_v1';

export function sanitizeRoomCode(raw) {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || DEFAULT_CLOUD_CONFIG.defaultRoom;
}

export function encodeDbParam(cfg) {
  if (!cfg || cfg.provider === 'none') return '';
  let compact = null;
  if (cfg.provider === 'leancloud' && cfg.leancloud?.appId && cfg.leancloud?.appKey && cfg.leancloud?.serverUrl) {
    compact = {
      p: 'leancloud',
      i: cfg.leancloud.appId.trim(),
      k: cfg.leancloud.appKey.trim(),
      u: cfg.leancloud.serverUrl.trim().replace(/\/+$/, ''),
    };
  } else if (cfg.provider === 'supabase' && cfg.supabase?.url && cfg.supabase?.anonKey) {
    compact = {
      p: 'supabase',
      u: cfg.supabase.url.trim().replace(/\/+$/, ''),
      k: cfg.supabase.anonKey.trim(),
      t: (cfg.supabase.table || 'qinghua_works').trim(),
    };
  }
  if (!compact) return '';
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeDbParam(encoded) {
  if (!encoded) return null;
  try {
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (obj.p === 'leancloud' && obj.i && obj.k && obj.u) {
      return {
        provider: 'leancloud',
        leancloud: { appId: obj.i, appKey: obj.k, serverUrl: obj.u },
        supabase: { ...DEFAULT_CLOUD_CONFIG.supabase },
      };
    }
    if (obj.p === 'supabase' && obj.u && obj.k) {
      return {
        provider: 'supabase',
        leancloud: { ...DEFAULT_CLOUD_CONFIG.leancloud },
        supabase: { url: obj.u, anonKey: obj.k, table: obj.t || 'qinghua_works' },
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSavedCloudConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        provider: parsed.provider || 'none',
        leancloud: { ...DEFAULT_CLOUD_CONFIG.leancloud, ...(parsed.leancloud || {}) },
        supabase: { ...DEFAULT_CLOUD_CONFIG.supabase, ...(parsed.supabase || {}) },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    provider: DEFAULT_CLOUD_CONFIG.provider,
    leancloud: { ...DEFAULT_CLOUD_CONFIG.leancloud },
    supabase: { ...DEFAULT_CLOUD_CONFIG.supabase },
  };
}

export function saveCloudConfig(cfg) {
  const clean = {
    provider: cfg.provider || 'none',
    leancloud: {
      appId: String(cfg.leancloud?.appId || '').trim(),
      appKey: String(cfg.leancloud?.appKey || '').trim(),
      serverUrl: String(cfg.leancloud?.serverUrl || '').trim().replace(/\/+$/, ''),
    },
    supabase: {
      url: String(cfg.supabase?.url || '').trim().replace(/\/+$/, ''),
      anonKey: String(cfg.supabase?.anonKey || '').trim(),
      table: String(cfg.supabase?.table || 'qinghua_works').trim() || 'qinghua_works',
    },
  };
  try {
    localStorage.setItem(STORAGE_DB_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function saveRoomCode(room) {
  const clean = sanitizeRoomCode(room);
  try {
    localStorage.setItem(STORAGE_ROOM_KEY, clean);
  } catch {
    // Ignore
  }
  return clean;
}

export function resolveRuntimeContext() {
  const params = new URLSearchParams(window.location.search);
  const studentLockedRoom = params.get('s');
  const roomParam = studentLockedRoom || params.get('room');
  let storedRoom = '';
  try {
    storedRoom = localStorage.getItem(STORAGE_ROOM_KEY) || '';
  } catch {
    storedRoom = '';
  }
  const room = sanitizeRoomCode(roomParam || storedRoom || DEFAULT_CLOUD_CONFIG.defaultRoom);

  const dbFromUrl = decodeDbParam(params.get('db'));
  const cloudCfg = dbFromUrl || loadSavedCloudConfig();

  return {
    room,
    isStudentLinkLocked: Boolean(studentLockedRoom),
    cloudCfg,
    studentCount: DEFAULT_CLOUD_CONFIG.studentCount,
    mqttBrokers: DEFAULT_CLOUD_CONFIG.mqttBrokers,
  };
}

export function buildStudentShareUrl(room, cloudCfg) {
  const url = new URL('index.html', window.location.href);
  url.search = '';
  url.searchParams.set('s', sanitizeRoomCode(room));
  const dbToken = encodeDbParam(cloudCfg);
  if (dbToken) {
    url.searchParams.set('db', dbToken);
  }
  return url.toString();
}
