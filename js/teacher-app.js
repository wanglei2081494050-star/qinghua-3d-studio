import { OBJECT_MAP } from './models-3d.js';
import { PatternCache } from './surface-painter.js';
import { StudioViewport } from './studio-viewport.js';
import {
  resolveRuntimeContext,
  loadSavedCloudConfig,
  saveCloudConfig,
  saveRoomCode,
  sanitizeRoomCode,
  buildStudentShareUrl,
} from './cloud-config.js';
import { ClassroomSyncEngine, testCloudDbConnection } from './cloud-sync.js';
import { buildModelFromSnapshot, renderDualViewCard } from './export-card.js';

const runtime = resolveRuntimeContext();

const els = {
  roomInput: document.getElementById('roomInput'),
  btnSwitchRoom: document.getElementById('btnSwitchRoom'),
  btnCopyLink: document.getElementById('btnCopyLink'),
  btnShowQr: document.getElementById('btnShowQr'),
  btnCloudCfg: document.getElementById('btnCloudCfg'),
  btnExportAll: document.getElementById('btnExportAll'),
  btnClearRoom: document.getElementById('btnClearRoom'),

  syncBadge: document.getElementById('syncBadge'),
  syncBadgeText: document.getElementById('syncBadgeText'),
  submitCountText: document.getElementById('submitCountText'),
  filterAllBtn: document.getElementById('filterAllBtn'),
  filterStarBtn: document.getElementById('filterStarBtn'),
  sortSelect: document.getElementById('sortSelect'),
  btnRefresh: document.getElementById('btnRefresh'),
  seatMatrix: document.getElementById('seatMatrix'),
  worksGrid: document.getElementById('worksGrid'),
  emptyState: document.getElementById('emptyState'),

  inspectOverlay: document.getElementById('inspectOverlay'),
  inspectTitle: document.getElementById('inspectTitle'),
  inspectCloseBtn: document.getElementById('inspectCloseBtn'),
  inspectStage: document.getElementById('inspectStage'),
  inspectCanvas: document.getElementById('inspectCanvas'),
  inspFrontBtn: document.getElementById('inspFrontBtn'),
  inspBackBtn: document.getElementById('inspBackBtn'),
  inspInnerBtn: document.getElementById('inspInnerBtn'),
  inspAutoRotBtn: document.getElementById('inspAutoRotBtn'),
  inspStarBtn: document.getElementById('inspStarBtn'),
  inspExportBtn: document.getElementById('inspExportBtn'),

  qrOverlay: document.getElementById('qrOverlay'),
  qrCloseBtn: document.getElementById('qrCloseBtn'),
  qrCanvas: document.getElementById('qrCanvas'),
  qrRoomLabel: document.getElementById('qrRoomLabel'),
  qrUrlInput: document.getElementById('qrUrlInput'),
  qrCopyBtn: document.getElementById('qrCopyBtn'),

  cloudOverlay: document.getElementById('cloudOverlay'),
  cloudCloseBtn: document.getElementById('cloudCloseBtn'),
  providerBtns: Array.from(document.querySelectorAll('#cloudOverlay [data-provider]')),
  cfgLeancloud: document.getElementById('cfgLeancloud'),
  cfgSupabase: document.getElementById('cfgSupabase'),
  lcAppId: document.getElementById('lcAppId'),
  lcAppKey: document.getElementById('lcAppKey'),
  lcServerUrl: document.getElementById('lcServerUrl'),
  sbUrl: document.getElementById('sbUrl'),
  sbAnonKey: document.getElementById('sbAnonKey'),
  sbTable: document.getElementById('sbTable'),
  sbSqlBox: document.getElementById('sbSqlBox'),
  copySqlBtn: document.getElementById('copySqlBtn'),
  cloudTestMsg: document.getElementById('cloudTestMsg'),
  cloudTestBtn: document.getElementById('cloudTestBtn'),
  cloudSaveBtn: document.getElementById('cloudSaveBtn'),

  toast: document.getElementById('toast'),
};

const state = {
  room: runtime.room,
  cloudCfg: loadSavedCloudConfig(),
  worksBySeat: new Map(),
  filterMode: 'all', // 'all' | 'starred'
  sortBy: 'seat', // 'seat' | 'time'
  inspectWork: null,
  draftProvider: 'none',
};

let syncEngine = null;
let inspectViewport = null;
let inspectModel = null;
let toastTimer = null;

function showToast(msg, duration = 2600) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), duration);
}

function formatTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function upsertWork(work) {
  if (!work || !work.seatNo) return;
  const prev = state.worksBySeat.get(work.seatNo);
  if (!prev || (work.updatedAt || 0) >= (prev.updatedAt || 0)) {
    state.worksBySeat.set(work.seatNo, work);
  }
}

function renderSeatMatrix() {
  els.seatMatrix.innerHTML = '';
  for (let i = 1; i <= runtime.studentCount; i += 1) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'seat-chip';
    chip.textContent = String(i);
    const w = state.worksBySeat.get(i);
    if (w) {
      chip.classList.add('submitted');
      const who = w.studentName ? ` ${w.studentName}` : '';
      chip.title = `${i}号${who} · ${w.objectName}（点击查看3D作品）`;
      chip.addEventListener('click', () => openInspectModal(w));
    }
    els.seatMatrix.appendChild(chip);
  }
  els.submitCountText.textContent = `已收到 ${state.worksBySeat.size} 份作品`;
}

function getFilteredSortedWorks() {
  let list = Array.from(state.worksBySeat.values());
  if (state.filterMode === 'starred') {
    list = list.filter((w) => w.starred);
  }
  if (state.sortBy === 'time') {
    list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } else {
    list.sort((a, b) => (a.seatNo || 0) - (b.seatNo || 0));
  }
  return list;
}

function renderWorksGrid() {
  const list = getFilteredSortedWorks();
  els.worksGrid.innerHTML = '';
  els.emptyState.classList.toggle('hidden', list.length > 0);

  for (const w of list) {
    const card = document.createElement('article');
    card.className = `work-card${w.starred ? ' starred' : ''}`;
    const studentLabel = w.studentName ? `${w.seatNo}号 · ${w.studentName}` : `${w.seatNo}号同学`;

    card.innerHTML = `
      <div class="work-thumb-wrap" title="点击打开 3D 立体旋转检阅">
        <img src="${w.thumbFront || ''}" alt="${studentLabel}" />
        <div class="work-badges">
          <span class="mini-tag">${w.objectName || '青花器物'}</span>
        </div>
      </div>
      <div class="work-meta">
        <span class="work-student">${studentLabel}</span>
        <span class="work-time">${formatTime(w.updatedAt)}</span>
      </div>
      <div class="work-actions">
        <button class="stk-btn btn-star" type="button">${w.starred ? '⭐ 已精选' : '☆ 精选'}</button>
        <button class="stk-btn btn-3d" type="button">👁 3D看</button>
        <button class="stk-btn btn-dl" type="button">💾 导出</button>
      </div>
    `;

    card.querySelector('.work-thumb-wrap').addEventListener('click', () => openInspectModal(w));
    card.querySelector('.btn-3d').addEventListener('click', () => openInspectModal(w));
    card.querySelector('.btn-star').addEventListener('click', () => toggleStarWork(w));
    card.querySelector('.btn-dl').addEventListener('click', () => exportSingleWorkCard(w));

    els.worksGrid.appendChild(card);
  }
}

function renderAll() {
  renderSeatMatrix();
  renderWorksGrid();
}

async function toggleStarWork(work) {
  const updated = {
    ...work,
    starred: !work.starred,
    updatedAt: Date.now(),
  };
  state.worksBySeat.set(work.seatNo, updated);
  if (state.inspectWork && state.inspectWork.seatNo === work.seatNo) {
    state.inspectWork = updated;
    els.inspStarBtn.textContent = updated.starred ? '⭐ 已设为优秀' : '⭐ 设为优秀';
  }
  renderAll();
  await syncEngine.submitWork(updated);
}

/* ============================================================
 * 3D Interactive Inspection Modal
 * ============================================================ */
async function openInspectModal(work) {
  await PatternCache.preloadAll();
  state.inspectWork = work;

  const who = work.studentName ? `${work.seatNo}号 ${work.studentName}` : `${work.seatNo}号同学`;
  els.inspectTitle.textContent = `${who} · ${work.objectName}`;
  els.inspStarBtn.textContent = work.starred ? '⭐ 已设为优秀' : '⭐ 设为优秀';
  els.inspInnerBtn.classList.toggle('hidden', work.objectId !== 'bowl');

  els.inspectOverlay.classList.add('open');

  if (!inspectViewport) {
    inspectViewport = new StudioViewport(els.inspectStage, els.inspectCanvas, { autoRotate: false });
  } else {
    inspectViewport.resize();
  }

  if (inspectModel) {
    for (const p of inspectModel.parts) p.dispose();
  }
  inspectModel = buildModelFromSnapshot(work.objectId, work.baseColor, work.sceneData);
  const meta = OBJECT_MAP[work.objectId] || OBJECT_MAP.vase;
  const shadowY = work.objectId === 'fan' ? -1.72 : work.objectId === 'plate' ? -0.14 : work.objectId === 'bowl' ? -0.48 : -0.92;
  inspectViewport.setObjectGroup(inspectModel.group, shadowY);
  inspectViewport.setCameraImmediate(meta.defaultCam.pos, meta.defaultCam.target);
  inspectViewport.controls.autoRotate = false;
  els.inspAutoRotBtn.textContent = '💫 自动旋转: 关';
}

function closeInspectModal() {
  els.inspectOverlay.classList.remove('open');
  if (inspectViewport) {
    inspectViewport.controls.autoRotate = false;
  }
}

async function exportSingleWorkCard(work) {
  await PatternCache.preloadAll();
  // Create a temporary hidden offscreen viewport container or reuse inspectViewport cleanly
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:720px;height:720px;';
  const canvas = document.createElement('canvas');
  holder.appendChild(canvas);
  document.body.appendChild(holder);

  const tempVp = new StudioViewport(holder, canvas);
  const model = buildModelFromSnapshot(work.objectId, work.baseColor, work.sceneData);
  tempVp.setObjectGroup(model.group, -0.92);

  const meta = OBJECT_MAP[work.objectId] || OBJECT_MAP.vase;
  const who = work.studentName ? `${work.seatNo}号 ${work.studentName}` : `${work.seatNo}号同学`;
  const dataUrl = await renderDualViewCard(tempVp, work.objectId, work.baseColor, {
    caption: `青花小设计师 · ${who}`,
    subCaption: meta.name,
  });

  for (const p of model.parts) p.dispose();
  tempVp.dispose();
  holder.remove();

  const link = document.createElement('a');
  link.download = `青花作业_${work.seatNo}号_${meta.shortName}.png`;
  link.href = dataUrl;
  link.click();
}

/* ============================================================
 * QR Code & Share Link
 * ============================================================ */
function getShareUrl() {
  return buildStudentShareUrl(state.room, state.cloudCfg);
}

function openQrModal() {
  const url = getShareUrl();
  els.qrRoomLabel.textContent = state.room;
  els.qrUrlInput.value = url;
  els.qrOverlay.classList.add('open');

  if (typeof window.qrcode !== 'undefined') {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const count = qr.getModuleCount();
    const canvas = els.qrCanvas;
    const size = 260;
    const pad = 12;
    const cell = (size - pad * 2) / count;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#123a6d';
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(pad + c * cell, pad + r * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
  }
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    const inp = document.createElement('textarea');
    inp.value = text;
    document.body.appendChild(inp);
    inp.select();
    document.execCommand('copy');
    inp.remove();
    showToast(okMsg);
  }
}

/* ============================================================
 * Cloud DB Config Modal
 * ============================================================ */
function setProviderUi(provider) {
  state.draftProvider = provider;
  els.providerBtns.forEach((b) => b.classList.toggle('active', b.dataset.provider === provider));
  els.cfgLeancloud.classList.toggle('hidden', provider !== 'leancloud');
  els.cfgSupabase.classList.toggle('hidden', provider !== 'supabase');
}

function readDraftCloudConfig() {
  return {
    provider: state.draftProvider,
    leancloud: {
      appId: els.lcAppId.value.trim(),
      appKey: els.lcAppKey.value.trim(),
      serverUrl: els.lcServerUrl.value.trim(),
    },
    supabase: {
      url: els.sbUrl.value.trim(),
      anonKey: els.sbAnonKey.value.trim(),
      table: els.sbTable.value.trim() || 'qinghua_works',
    },
  };
}

function openCloudModal() {
  const cfg = loadSavedCloudConfig();
  state.cloudCfg = cfg;
  setProviderUi(cfg.provider || 'none');
  els.lcAppId.value = cfg.leancloud?.appId || '';
  els.lcAppKey.value = cfg.leancloud?.appKey || '';
  els.lcServerUrl.value = cfg.leancloud?.serverUrl || '';
  els.sbUrl.value = cfg.supabase?.url || '';
  els.sbAnonKey.value = cfg.supabase?.anonKey || '';
  els.sbTable.value = cfg.supabase?.table || 'qinghua_works';
  els.cloudTestMsg.textContent = '';
  els.cloudOverlay.classList.add('open');
}

/* ============================================================
 * Event Bindings & Startup
 * ============================================================ */
function bindEvents() {
  els.roomInput.value = state.room;

  els.btnSwitchRoom.addEventListener('click', async () => {
    const newRoom = saveRoomCode(els.roomInput.value);
    els.roomInput.value = newRoom;
    state.room = newRoom;
    state.worksBySeat.clear();
    syncEngine.setRoom(newRoom);
    const initial = await syncEngine.loadInitialWorks();
    for (const w of initial) upsertWork(w);
    renderAll();
    showToast(`已切换至班级 ${newRoom}`);
  });

  els.btnCopyLink.addEventListener('click', () => {
    copyText(getShareUrl(), '已复制学生创作链接（已隐藏教师端入口），可发至班级群！');
  });

  els.btnShowQr.addEventListener('click', openQrModal);
  els.qrCloseBtn.addEventListener('click', () => els.qrOverlay.classList.remove('open'));
  els.qrOverlay.addEventListener('click', (e) => {
    if (e.target === els.qrOverlay) els.qrOverlay.classList.remove('open');
  });
  els.qrCopyBtn.addEventListener('click', () => {
    copyText(els.qrUrlInput.value, '已复制学生链接！');
  });

  els.btnRefresh.addEventListener('click', async () => {
    const initial = await syncEngine.loadInitialWorks();
    for (const w of initial) upsertWork(w);
    renderAll();
    showToast('已重新拉取云端与本地最新作品');
  });

  els.filterAllBtn.addEventListener('click', () => {
    state.filterMode = 'all';
    els.filterAllBtn.classList.add('active');
    els.filterStarBtn.classList.remove('active');
    renderWorksGrid();
  });

  els.filterStarBtn.addEventListener('click', () => {
    state.filterMode = 'starred';
    els.filterStarBtn.classList.add('active');
    els.filterAllBtn.classList.remove('active');
    renderWorksGrid();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sortBy = els.sortSelect.value;
    renderWorksGrid();
  });

  els.btnExportAll.addEventListener('click', async () => {
    const list = getFilteredSortedWorks();
    if (list.length === 0) {
      showToast('当前没有可导出的学生作品');
      return;
    }
    showToast(`正在依次生成并导出 ${list.length} 份双面作品图…`, 3500);
    for (const w of list) {
      await exportSingleWorkCard(w);
      await new Promise((r) => setTimeout(r, 250));
    }
  });

  els.btnClearRoom.addEventListener('click', async () => {
    if (!window.confirm(`确定清空班级「${state.room}」的所有学生提交记录吗？此操作不可恢复。`)) return;
    const seats = Array.from(state.worksBySeat.keys());
    await syncEngine.clearRoomWorks(seats);
    state.worksBySeat.clear();
    renderAll();
    showToast('已清空本班提交记录');
  });

  // Inspection modal controls
  els.inspectCloseBtn.addEventListener('click', closeInspectModal);
  els.inspectOverlay.addEventListener('click', (e) => {
    if (e.target === els.inspectOverlay) closeInspectModal();
  });
  els.inspFrontBtn.addEventListener('click', () => {
    if (!state.inspectWork || !inspectViewport) return;
    const meta = OBJECT_MAP[state.inspectWork.objectId];
    els.inspAutoRotBtn.textContent = '💫 自动旋转: 关';
    inspectViewport.flyTo(meta.defaultCam.pos, meta.defaultCam.target);
  });
  els.inspBackBtn.addEventListener('click', () => {
    if (!state.inspectWork || !inspectViewport) return;
    const meta = OBJECT_MAP[state.inspectWork.objectId];
    els.inspAutoRotBtn.textContent = '💫 自动旋转: 关';
    inspectViewport.flyTo(meta.backCam.pos, meta.backCam.target);
  });
  els.inspInnerBtn.addEventListener('click', () => {
    if (!inspectViewport || !OBJECT_MAP.bowl.topCam) return;
    els.inspAutoRotBtn.textContent = '💫 自动旋转: 关';
    inspectViewport.flyTo(OBJECT_MAP.bowl.topCam.pos, OBJECT_MAP.bowl.topCam.target);
  });
  els.inspAutoRotBtn.addEventListener('click', () => {
    if (!inspectViewport) return;
    const next = !inspectViewport.controls.autoRotate;
    inspectViewport.controls.autoRotate = next;
    els.inspAutoRotBtn.textContent = next ? '💫 自动旋转: 开' : '💫 自动旋转: 关';
  });
  els.inspStarBtn.addEventListener('click', () => {
    if (state.inspectWork) toggleStarWork(state.inspectWork);
  });
  els.inspExportBtn.addEventListener('click', async () => {
    if (!state.inspectWork || !inspectViewport) return;
    const w = state.inspectWork;
    const meta = OBJECT_MAP[w.objectId] || OBJECT_MAP.vase;
    const who = w.studentName ? `${w.seatNo}号 ${w.studentName}` : `${w.seatNo}号同学`;
    const dataUrl = await renderDualViewCard(inspectViewport, w.objectId, w.baseColor, {
      caption: `青花小设计师 · ${who}`,
      subCaption: meta.name,
    });
    const link = document.createElement('a');
    link.download = `青花作业_${w.seatNo}号_${meta.shortName}.png`;
    link.href = dataUrl;
    link.click();
  });

  // Cloud DB Modal
  els.btnCloudCfg.addEventListener('click', openCloudModal);
  els.cloudCloseBtn.addEventListener('click', () => els.cloudOverlay.classList.remove('open'));
  els.cloudOverlay.addEventListener('click', (e) => {
    if (e.target === els.cloudOverlay) els.cloudOverlay.classList.remove('open');
  });
  els.providerBtns.forEach((btn) => {
    btn.addEventListener('click', () => setProviderUi(btn.dataset.provider));
  });
  els.copySqlBtn.addEventListener('click', () => {
    copyText(els.sbSqlBox.textContent, '建表 SQL 已复制！');
  });
  els.cloudTestBtn.addEventListener('click', async () => {
    const draft = readDraftCloudConfig();
    if (draft.provider === 'none') {
      els.cloudTestMsg.textContent = '当前使用免配置实时 MQTT 课堂通道，无需额外数据库即可收作业。';
      return;
    }
    els.cloudTestMsg.textContent = '正在测试云数据库连接…';
    const res = await testCloudDbConnection(draft);
    els.cloudTestMsg.textContent = res.message;
  });
  els.cloudSaveBtn.addEventListener('click', async () => {
    const saved = saveCloudConfig(readDraftCloudConfig());
    state.cloudCfg = saved;
    syncEngine.setCloudConfig(saved);
    els.cloudOverlay.classList.remove('open');
    const initial = await syncEngine.loadInitialWorks();
    for (const w of initial) upsertWork(w);
    renderAll();
    showToast('云数据库配置已保存！学生链接将自动携带公开连接参数。', 3200);
  });
}

async function init() {
  bindEvents();
  await PatternCache.preloadAll();

  syncEngine = new ClassroomSyncEngine({
    room: state.room,
    cloudCfg: state.cloudCfg,
    onStatusChange(st) {
      els.syncBadgeText.textContent = st.label;
      els.syncBadge.classList.toggle('pending', !st.mqttConnected && !st.hasCloudDb);
    },
    onWorkReceived(work) {
      upsertWork(work);
      renderAll();
      showToast(`收到 ${work.seatNo}号${work.studentName ? ` (${work.studentName})` : ''} 的新作品！`);
    },
    onRoomCleared() {
      state.worksBySeat.clear();
      renderAll();
    },
  });

  syncEngine.connect();
  const initial = await syncEngine.loadInitialWorks();
  for (const w of initial) upsertWork(w);
  renderAll();
}

init().catch((err) => {
  console.error(err);
  showToast('教师端初始化遇到异常，请刷新重试');
});
