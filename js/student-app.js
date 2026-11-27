import * as THREE from '../vendor/three.module.js';
import { PATTERNS, PATTERN_MAP } from './patterns-data.js';
import { OBJECT_CATALOG, OBJECT_MAP, createObjectInstance, getObjectIconSvg } from './models-3d.js';
import { PatternCache, BRUSH_PALETTE, HistoryManager } from './surface-painter.js';
import { StudioViewport } from './studio-viewport.js';
import { ScenePreviewController } from './scene-preview.js';
import { resolveRuntimeContext } from './cloud-config.js';
import { ClassroomSyncEngine } from './cloud-sync.js';
import { renderDualViewCard, captureSubmissionThumbs, buildModelFromSnapshot } from './export-card.js';

const runtime = resolveRuntimeContext();

const els = {
  cover: document.getElementById('cover'),
  coverVasesWrap: document.getElementById('coverVasesWrap'),
  teacherEntryBtn: document.getElementById('teacherEntryBtn'),
  enterBtn: document.getElementById('enterBtn'),
  roomPill: document.getElementById('roomPill'),
  activeObjLabel: document.getElementById('activeObjLabel'),

  objGrid: document.getElementById('objGrid'),

  canvasCard: document.getElementById('canvasCard'),
  glCanvas: document.getElementById('glCanvas'),
  modeBtns: Array.from(document.querySelectorAll('#modeBar .mode-btn')),

  stkBar: document.getElementById('stkBar'),
  bZoomOut: document.getElementById('bZoomOut'),
  bZoomIn: document.getElementById('bZoomIn'),
  stkScaleRange: document.getElementById('stkScaleRange'),
  bRotL: document.getElementById('bRotL'),
  bRotR: document.getElementById('bRotR'),
  bWrapRing: document.getElementById('bWrapRing'),
  bCopy: document.getElementById('bCopy'),
  bDel: document.getElementById('bDel'),

  btnTurnLeft: document.getElementById('btnTurnLeft'),
  btnTurnRight: document.getElementById('btnTurnRight'),
  btnTurnBack: document.getElementById('btnTurnBack'),
  btnLookInner: document.getElementById('btnLookInner'),
  btnResetView: document.getElementById('btnResetView'),

  btnScene: document.getElementById('btnScene'),
  btnSave: document.getElementById('btnSave'),
  btnSubmit: document.getElementById('btnSubmit'),
  btnUndo: document.getElementById('btnUndo'),
  btnRedo: document.getElementById('btnRedo'),
  btnClear: document.getElementById('btnClear'),

  patFilterBtns: Array.from(document.querySelectorAll('#patFilterBar .cat-pill')),
  patGrid: document.getElementById('patGrid'),

  brushSwatches: Array.from(document.querySelectorAll('.brush-colors .swatch-btn')),
  brushEraser: document.getElementById('brushEraser'),
  sizeRange: document.getElementById('sizeRange'),
  sizePreview: document.getElementById('sizePreview'),
  sizeDot: document.getElementById('sizeDot'),

  sceneOverlay: document.getElementById('sceneOverlay'),
  sceneTitle: document.getElementById('sceneTitle'),
  sceneHint: document.getElementById('sceneHint'),
  sceneCanvas: document.getElementById('sceneCanvas'),
  sceneScaleRange: document.getElementById('sceneScaleRange'),
  sceneDownloadBtn: document.getElementById('sceneDownloadBtn'),
  sceneCloseBtn: document.getElementById('sceneCloseBtn'),
  sceneSideBtns: Array.from(document.querySelectorAll('.scene-side-btn')),

  submitOverlay: document.getElementById('submitOverlay'),
  submitCloseBtn: document.getElementById('submitCloseBtn'),
  submitPrevImg: document.getElementById('submitPrevImg'),
  submitStatus: document.getElementById('submitStatus'),
  studentNameInput: document.getElementById('studentNameInput'),
  numGrid: document.getElementById('numGrid'),
  btnCancelSubmit: document.getElementById('btnCancelSubmit'),
  btnConfirmSubmit: document.getElementById('btnConfirmSubmit'),

  toast: document.getElementById('toast'),
};

const state = {
  activeObjectId: 'vase',
  baseColor: 'white',
  patternTint: 'blue',
  patternFilter: 'all',
  mode: 'sticker', // 'rotate' | 'sticker' | 'brush' | 'eraser'
  brushColor: 'blue',
  brushSize: 8,
  selectedPart: null,
  selectedStickerId: null,
  selectedSeat: null,
  submittedSeats: new Set(),
  objectSessions: new Map(), // objectId -> { baseColor, snapshot, history }
};

let viewport = null;
let activeModel = null;
let syncEngine = null;
let scenePreview = null;
let toastTimer = null;

function showToast(msg, duration = 2400) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), duration);
}

function getActiveHistory() {
  let sess = state.objectSessions.get(state.activeObjectId);
  if (!sess) {
    sess = { baseColor: state.baseColor, snapshot: null, history: new HistoryManager(50) };
    state.objectSessions.set(state.activeObjectId, sess);
  }
  return sess.history;
}

function captureSnapshot() {
  return {
    objectId: state.activeObjectId,
    baseColor: state.baseColor,
    parts: activeModel ? activeModel.parts.map((p) => p.serialize()) : [],
  };
}

function saveCurrentSession() {
  if (!activeModel) return;
  const sess = state.objectSessions.get(state.activeObjectId) || {
    baseColor: state.baseColor,
    snapshot: null,
    history: new HistoryManager(50),
  };
  sess.baseColor = state.baseColor;
  sess.snapshot = captureSnapshot();
  state.objectSessions.set(state.activeObjectId, sess);
}

function pushHistory() {
  if (!activeModel) return;
  const snap = captureSnapshot();
  getActiveHistory().push(snap);
  saveCurrentSession();
  updateHistoryButtons();
}

function updateHistoryButtons() {
  const hist = getActiveHistory();
  els.btnUndo.disabled = !hist.canUndo();
  els.btnRedo.disabled = !hist.canRedo();
}

function compositeAllParts(showSelection = true) {
  if (!activeModel) return;
  for (const part of activeModel.parts) {
    const selId = (showSelection && state.selectedPart === part) ? state.selectedStickerId : null;
    part.composite(selId, showSelection);
  }
}

function updateStickerToolbar() {
  const part = state.selectedPart;
  const stk = part && state.selectedStickerId ? part.getStickerById(state.selectedStickerId) : null;
  if (!stk) {
    els.stkBar.classList.add('hidden');
    return;
  }
  els.stkBar.classList.remove('hidden');
  els.stkScaleRange.value = String(stk.scale);
  const meta = PATTERN_MAP[stk.patternId];
  const canWrap = Boolean(part.wrapU && meta && meta.isBorderStrip);
  els.bWrapRing.classList.toggle('hidden', !canWrap);
  els.bWrapRing.textContent = stk.isWrappedRing ? '📐 取消环绕' : '🔄 环绕一圈';
}

function selectSticker(part, stickerId) {
  state.selectedPart = part;
  state.selectedStickerId = stickerId;
  compositeAllParts(true);
  updateStickerToolbar();
}

function clearSelection() {
  if (!state.selectedStickerId) return;
  state.selectedPart = null;
  state.selectedStickerId = null;
  compositeAllParts(false);
  updateStickerToolbar();
}

function updateHudLabel() {
  const meta = OBJECT_MAP[state.activeObjectId];
  els.activeObjLabel.textContent = meta.name;
}

function updateBrushUI() {
  const isEraser = state.mode === 'eraser';
  els.brushSwatches.forEach((btn) => {
    btn.classList.toggle('active', !isEraser && btn.dataset.color === state.brushColor);
  });
  els.brushEraser.classList.toggle('active', isEraser);

  const dotSize = Math.max(4, Math.min(34, state.brushSize * 0.8));
  els.sizeDot.style.width = `${dotSize}px`;
  els.sizeDot.style.height = `${dotSize}px`;
  els.sizeDot.style.background = isEraser
    ? '#e49d95'
    : (BRUSH_PALETTE[state.brushColor] || BRUSH_PALETTE.blue);
}

function setMode(newMode) {
  state.mode = newMode;
  els.modeBtns.forEach((b) => {
    const active = b.dataset.mode === newMode || (newMode === 'eraser' && b.dataset.mode === 'brush');
    b.classList.toggle('active', active);
  });
  els.glCanvas.classList.remove('mode-rotate', 'mode-sticker', 'mode-brush', 'mode-eraser');
  els.glCanvas.classList.add(`mode-${newMode}`);
  if (newMode === 'brush' || newMode === 'eraser') {
    clearSelection();
  }
  updateBrushUI();
}

function switchObject(objectId) {
  if (activeModel) {
    saveCurrentSession();
    for (const p of activeModel.parts) p.dispose();
  }

  clearSelection();
  state.activeObjectId = objectId;

  document.querySelectorAll('#objGrid .obj-card').forEach((c) => {
    c.classList.toggle('active', c.dataset.id === objectId);
  });

  const meta = OBJECT_MAP[objectId] || OBJECT_MAP.vase;
  const savedSess = state.objectSessions.get(objectId);

  state.baseColor = 'white';
  if (savedSess && savedSess.snapshot) {
    activeModel = buildModelFromSnapshot(objectId, 'white', savedSess.snapshot);
  } else {
    activeModel = createObjectInstance(objectId);
    const hist = new HistoryManager(50);
    const initial = {
      objectId,
      baseColor: 'white',
      parts: activeModel.parts.map((p) => p.serialize()),
    };
    hist.reset(initial);
    state.objectSessions.set(objectId, { baseColor: 'white', snapshot: initial, history: hist });
  }

  const shadowY = objectId === 'fan' ? -1.72 : objectId === 'plate' ? -0.14 : objectId === 'bowl' ? -0.48 : -0.92;
  viewport.setObjectGroup(activeModel.group, shadowY);
  viewport.setCameraImmediate(meta.defaultCam.pos, meta.defaultCam.target);

  els.btnLookInner.classList.toggle('hidden', objectId !== 'bowl');
  updateBrushUI();
  updateHudLabel();
  updateHistoryButtons();
}

function restoreSnapshot(snap) {
  if (!snap || !activeModel) return;
  state.baseColor = 'white';

  const map = new Map((snap.parts || []).map((p) => [p.partId, p]));
  for (const part of activeModel.parts) {
    part.loadState(map.get(part.partId), null, false);
  }
  activeModel.onBaseColorChange('white');
  clearSelection();
  compositeAllParts(false);

  updateHudLabel();
  saveCurrentSession();
  updateHistoryButtons();
}

/* ============================================================
 * Raycasting & Pattern Placement
 * ============================================================ */
const raycaster = new THREE.Raycaster();

function pickSurfaceAtClient(clientX, clientY) {
  if (!activeModel) return null;
  const rect = els.glCanvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, viewport.camera);
  const hits = raycaster.intersectObject(activeModel.group, true);
  if (!hits.length) return null;
  const first = hits[0];
  if (!first.object.userData?.decoratable || !first.uv) {
    return null;
  }
  return { part: first.object.userData.part, uv: first.uv };
}

function pickFacingSurfaceCenter() {
  if (!activeModel) return null;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), viewport.camera);
  const hits = raycaster.intersectObject(activeModel.group, true);
  for (const h of hits) {
    if (h.object.userData?.decoratable && h.uv) {
      return { part: h.object.userData.part, uv: h.uv };
    }
  }
  // Fallback: pick whichever decoratable mesh sits closest to camera direction
  const camDir = viewport.camera.position.clone().normalize();
  if (activeModel.decorMeshes.length > 1 && camDir.z < 0) {
    return { part: activeModel.parts[1], uv: new THREE.Vector2(0.5, 0.52) };
  }
  return { part: activeModel.parts[0], uv: new THREE.Vector2(0.5, 0.52) };
}

function stampPattern(patternId, dropHit = null) {
  const hit = dropHit || pickFacingSurfaceCenter();
  if (!hit) return;
  const meta = PATTERN_MAP[patternId];
  const defaultScale = meta && meta.isBorderStrip ? 1.15 : 1.0;

  const stk = hit.part.addSticker({
    patternId,
    u: hit.uv.x,
    v: hit.uv.y,
    scale: defaultScale,
    rotation: 0,
    tint: 'blue',
    autoTint: false,
    isWrappedRing: false,
  });
  setMode('sticker');
  selectSticker(hit.part, stk.id);
  pushHistory();
}

function setupCanvasInteraction() {
  let dragMode = null; // 'sticker' | 'stroke'
  let activePart = null;
  let activeSticker = null;
  let activeStroke = null;
  let stickerOffset = { du: 0, dv: 0 };
  let lastHitU = 0;
  let moved = false;

  els.glCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const hit = pickSurfaceAtClient(e.clientX, e.clientY);

    if (!hit) {
      // Background or non-decoratable handle/frame: let OrbitControls rotate freely
      viewport.controls.enabled = true;
      if (state.mode !== 'brush' && state.mode !== 'eraser') {
        clearSelection();
      }
      return;
    }

    if (state.mode === 'brush' || state.mode === 'eraser') {
      viewport.controls.enabled = false;
      els.glCanvas.setPointerCapture(e.pointerId);
      dragMode = 'stroke';
      activePart = hit.part;
      const tool = state.mode === 'eraser' ? 'eraser' : 'brush';
      activeStroke = activePart.beginStroke(tool, state.brushColor, state.brushSize, hit.uv.x, hit.uv.y);
      compositeAllParts(false);
      moved = true;
      return;
    }

    // Sticker / Rotate mode: drag existing sticker if clicked, otherwise rotate 3D object
    const foundStk = hit.part.hitTestSticker(hit.uv.x, hit.uv.y);
    if (foundStk) {
      viewport.controls.enabled = false;
      els.glCanvas.setPointerCapture(e.pointerId);
      dragMode = 'sticker';
      activePart = hit.part;
      activeSticker = foundStk;
      lastHitU = hit.uv.x;
      let du = foundStk.u - hit.uv.x;
      if (activePart.wrapU) {
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
      }
      stickerOffset = { du, dv: foundStk.v - hit.uv.y };
      moved = false;
      selectSticker(activePart, foundStk.id);
    } else {
      clearSelection();
      viewport.controls.enabled = true;
    }
  });

  els.glCanvas.addEventListener('pointermove', (e) => {
    if (!dragMode || !activePart) return;
    const hit = pickSurfaceAtClient(e.clientX, e.clientY);
    if (!hit || hit.part !== activePart) return;

    if (dragMode === 'stroke' && activeStroke) {
      if (activePart.extendStroke(activeStroke, hit.uv.x, hit.uv.y)) {
        compositeAllParts(false);
      }
    } else if (dragMode === 'sticker' && activeSticker) {
      let nu = hit.uv.x + stickerOffset.du;
      if (activePart.wrapU) {
        if (Math.abs(hit.uv.x - lastHitU) > 0.5) {
          lastHitU = hit.uv.x;
        }
        nu = ((nu % 1) + 1) % 1;
      } else {
        nu = Math.min(0.96, Math.max(0.04, nu));
      }
      const nv = Math.min(0.96, Math.max(0.04, hit.uv.y + stickerOffset.dv));
      if (!activeSticker.isWrappedRing) {
        activeSticker.u = nu;
      }
      activeSticker.v = nv;
      lastHitU = hit.uv.x;
      moved = true;
      compositeAllParts(true);
    }
  });

  const endPointer = () => {
    if (dragMode) {
      if (dragMode === 'stroke' || moved) {
        pushHistory();
      }
      dragMode = null;
      activePart = null;
      activeSticker = null;
      activeStroke = null;
      moved = false;
    }
    viewport.controls.enabled = true;
  };

  els.glCanvas.addEventListener('pointerup', endPointer);
  els.glCanvas.addEventListener('pointercancel', endPointer);

  // Drag & drop directly from pattern panel onto 3D surface
  els.glCanvas.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  els.glCanvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const patId = e.dataTransfer?.getData('text/plain');
    if (!patId || !PATTERN_MAP[patId]) return;
    const hit = pickSurfaceAtClient(e.clientX, e.clientY);
    stampPattern(patId, hit);
  });
}

/* ============================================================
 * UI Builders & Event Wiring
 * ============================================================ */
function renderObjectGrid() {
  els.objGrid.innerHTML = '';
  for (const obj of OBJECT_CATALOG) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'obj-card';
    btn.dataset.id = obj.id;
    btn.innerHTML = `${getObjectIconSvg(obj.id)}<span>${obj.shortName}</span>`;
    btn.addEventListener('click', () => switchObject(obj.id));
    els.objGrid.appendChild(btn);
  }
}

function renderPatternGrid() {
  els.patGrid.innerHTML = '';
  const list = PATTERNS.filter((p) => {
    if (state.patternFilter === 'all') return true;
    if (state.patternFilter === 'fish') return p.category === 'fish' || p.category === 'plant';
    return p.category === state.patternFilter;
  });

  for (const pat of list) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'pat-card';
    card.title = `${pat.name}（点击贴上，或拖到右侧3D器物上）`;
    card.draggable = true;
    card.innerHTML = `<img src="${pat.src}" alt="${pat.name}" loading="lazy" /><span class="pat-name">${pat.name}</span>`;
    card.addEventListener('click', () => stampPattern(pat.id));
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/plain', pat.id);
    });
    els.patGrid.appendChild(card);
  }
}

function renderSeatNumbers() {
  els.numGrid.innerHTML = '';
  for (let i = 1; i <= runtime.studentCount; i += 1) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'num-btn';
    btn.textContent = String(i);
    btn.dataset.seat = String(i);
    if (state.submittedSeats.has(i)) btn.classList.add('has-work');
    if (state.selectedSeat === i) btn.classList.add('selected');
    btn.addEventListener('click', () => {
      state.selectedSeat = i;
      document.querySelectorAll('#numGrid .num-btn').forEach((b) => {
        b.classList.toggle('selected', Number(b.dataset.seat) === i);
      });
      els.btnConfirmSubmit.disabled = false;
    });
    els.numGrid.appendChild(btn);
  }
}

function updateSubmittedSeatDots() {
  document.querySelectorAll('#numGrid .num-btn').forEach((b) => {
    const seat = Number(b.dataset.seat);
    b.classList.toggle('has-work', state.submittedSeats.has(seat));
  });
}

function bindUIControls() {
  if (runtime.isStudentLinkLocked) {
    els.teacherEntryBtn.classList.add('hidden');
  } else {
    els.teacherEntryBtn.href = `teacher.html?room=${encodeURIComponent(runtime.room)}`;
  }

  els.roomPill.textContent = `班级: ${runtime.room}`;

  const enterStudio = () => {
    els.cover.classList.add('hidden');
    viewport?.resize();
  };
  els.enterBtn.addEventListener('click', enterStudio);
  els.coverVasesWrap?.addEventListener('click', enterStudio);

  els.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setMode(btn.dataset.mode);
    });
  });

  els.patFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.patternFilter = btn.dataset.cat;
      els.patFilterBtns.forEach((b) => b.classList.toggle('active', b === btn));
      renderPatternGrid();
    });
  });

  // Brush controls
  els.brushSwatches.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.brushColor = btn.dataset.color || 'blue';
      setMode('brush');
    });
  });
  els.brushEraser.addEventListener('click', () => {
    setMode('eraser');
  });
  els.sizeRange.addEventListener('input', () => {
    state.brushSize = Number(els.sizeRange.value);
    updateBrushUI();
  });

  // Floating Sticker Toolbar actions
  const mutateSelected = (fn, record = true) => {
    if (!state.selectedPart || !state.selectedStickerId) return;
    const stk = state.selectedPart.getStickerById(state.selectedStickerId);
    if (!stk) return;
    fn(stk, state.selectedPart);
    compositeAllParts(true);
    updateStickerToolbar();
    if (record) pushHistory();
  };

  els.bZoomIn.addEventListener('click', () => {
    mutateSelected((s) => { s.scale = Math.min(2.4, Math.round((s.scale + 0.14) * 100) / 100); });
  });
  els.bZoomOut.addEventListener('click', () => {
    mutateSelected((s) => { s.scale = Math.max(0.25, Math.round((s.scale - 0.14) * 100) / 100); });
  });
  els.stkScaleRange.addEventListener('input', () => {
    mutateSelected((s) => { s.scale = parseFloat(els.stkScaleRange.value); }, false);
  });
  els.stkScaleRange.addEventListener('change', () => pushHistory());

  els.bRotL.addEventListener('click', () => {
    mutateSelected((s) => { s.rotation = (s.rotation - 15) % 360; });
  });
  els.bRotR.addEventListener('click', () => {
    mutateSelected((s) => { s.rotation = (s.rotation + 15) % 360; });
  });
  els.bWrapRing.addEventListener('click', () => {
    mutateSelected((s) => { s.isWrappedRing = !s.isWrappedRing; });
  });
  els.bCopy.addEventListener('click', () => {
    if (!state.selectedPart || !state.selectedStickerId) return;
    const s = state.selectedPart.getStickerById(state.selectedStickerId);
    if (!s) return;
    const copy = state.selectedPart.addSticker({
      patternId: s.patternId,
      u: state.selectedPart.wrapU ? (s.u + 0.08) % 1 : Math.min(0.92, s.u + 0.06),
      v: Math.max(0.08, s.v - 0.06),
      scale: s.scale,
      rotation: s.rotation,
      flipX: s.flipX,
      tint: s.tint,
      autoTint: s.autoTint,
      isWrappedRing: false,
    });
    selectSticker(state.selectedPart, copy.id);
    pushHistory();
  });
  els.bDel.addEventListener('click', () => {
    if (!state.selectedPart || !state.selectedStickerId) return;
    state.selectedPart.removeSticker(state.selectedStickerId);
    clearSelection();
    pushHistory();
  });

  // Quick 3D Rotation Buttons
  els.btnTurnLeft.addEventListener('click', () => viewport.orbitHorizontalStep(-Math.PI / 2));
  els.btnTurnRight.addEventListener('click', () => viewport.orbitHorizontalStep(Math.PI / 2));
  els.btnTurnBack.addEventListener('click', () => {
    const meta = OBJECT_MAP[state.activeObjectId];
    viewport.flyTo(meta.backCam.pos, meta.backCam.target);
  });
  els.btnLookInner.addEventListener('click', () => {
    const meta = OBJECT_MAP.bowl;
    if (meta.topCam) viewport.flyTo(meta.topCam.pos, meta.topCam.target);
  });
  els.btnResetView.addEventListener('click', () => {
    const meta = OBJECT_MAP[state.activeObjectId];
    viewport.flyTo(meta.defaultCam.pos, meta.defaultCam.target);
  });

  // Bottom Main Actions
  els.btnUndo.addEventListener('click', () => {
    const snap = getActiveHistory().undo();
    if (snap) restoreSnapshot(snap);
  });

  els.btnRedo.addEventListener('click', () => {
    const snap = getActiveHistory().redo();
    if (snap) restoreSnapshot(snap);
  });

  els.btnClear.addEventListener('click', () => {
    if (!window.confirm('确定要清空当前器物上的图案和画笔，重新开始吗？')) return;
    clearSelection();
    for (const p of activeModel.parts) p.clearAll();
    compositeAllParts(false);
    pushHistory();
    showToast('已清空当前作品，可以重新创作啦');
  });

  els.btnScene.addEventListener('click', () => {
    scenePreview.open(state.activeObjectId);
  });

  els.btnSave.addEventListener('click', async () => {
    compositeAllParts(false);
    const meta = OBJECT_MAP[state.activeObjectId];
    const dataUrl = await renderDualViewCard(viewport, state.activeObjectId, state.baseColor, {
      caption: '青花小设计师 · 3D立体作品卡',
      subCaption: meta.name,
    });
    compositeAllParts(true);
    const link = document.createElement('a');
    link.download = `青花3D作品_${meta.shortName}_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    showToast('作品高清双面图已保存到本地！');
  });

  // Submit Modal
  els.btnSubmit.addEventListener('click', async () => {
    compositeAllParts(false);
    const meta = OBJECT_MAP[state.activeObjectId];
    const previewUrl = await renderDualViewCard(viewport, state.activeObjectId, state.baseColor, {
      caption: '青花3D立体作品预览',
      subCaption: meta.name,
    });
    compositeAllParts(true);
    els.submitPrevImg.src = previewUrl;
    updateSubmittedSeatDots();
    els.submitOverlay.classList.add('open');
  });

  const closeSubmit = () => els.submitOverlay.classList.remove('open');
  els.submitCloseBtn.addEventListener('click', closeSubmit);
  els.btnCancelSubmit.addEventListener('click', closeSubmit);
  els.submitOverlay.addEventListener('click', (e) => {
    if (e.target === els.submitOverlay) closeSubmit();
  });

  els.btnConfirmSubmit.addEventListener('click', async () => {
    if (!state.selectedSeat) return;
    els.btnConfirmSubmit.disabled = true;
    els.btnConfirmSubmit.textContent = '正在提交…';

    compositeAllParts(false);
    const { thumbFront, thumbBack } = captureSubmissionThumbs(viewport, state.activeObjectId);
    const meta = OBJECT_MAP[state.activeObjectId];
    const payload = {
      seatNo: state.selectedSeat,
      studentName: els.studentNameInput.value.trim(),
      objectId: state.activeObjectId,
      objectName: meta.name,
      baseColor: state.baseColor,
      starred: false,
      updatedAt: Date.now(),
      thumbFront,
      thumbBack,
      sceneData: {
        parts: activeModel.parts.map((p) => p.serialize()),
      },
    };
    compositeAllParts(true);

    const { results } = await syncEngine.submitWork(payload);
    state.submittedSeats.add(state.selectedSeat);
    updateSubmittedSeatDots();

    els.btnConfirmSubmit.disabled = false;
    els.btnConfirmSubmit.textContent = '确认提交 ✔';
    closeSubmit();

    if (results.mqtt || results.cloudDb) {
      showToast(`✔ ${state.selectedSeat}号作品已提交并同步给老师！`, 3200);
    } else {
      showToast(`✔ ${state.selectedSeat}号作品已保存在本机（等待网络通道重连）`, 3200);
    }
  });
}

async function init() {
  renderObjectGrid();
  renderPatternGrid();
  renderSeatNumbers();
  bindUIControls();

  viewport = new StudioViewport(els.canvasCard, els.glCanvas);
  scenePreview = new ScenePreviewController(
    {
      overlay: els.sceneOverlay,
      title: els.sceneTitle,
      hint: els.sceneHint,
      canvas: els.sceneCanvas,
      scaleRange: els.sceneScaleRange,
      downloadBtn: els.sceneDownloadBtn,
      closeBtn: els.sceneCloseBtn,
      sideBtns: els.sceneSideBtns,
    },
    (side) => {
      compositeAllParts(false);
      const meta = OBJECT_MAP[state.activeObjectId];
      const pose = side === 'back' ? meta.backCam : meta.defaultCam;
      const url = viewport.capturePose(pose.pos, pose.target, {
        width: 720,
        height: 720,
        hideShadow: true,
        mime: 'image/png',
      });
      compositeAllParts(true);
      return url;
    }
  );

  await PatternCache.preloadAll();
  switchObject('vase');
  setupCanvasInteraction();
  updateBrushUI();

  syncEngine = new ClassroomSyncEngine({
    room: runtime.room,
    cloudCfg: runtime.cloudCfg,
    onWorkReceived(w) {
      if (w?.seatNo) {
        state.submittedSeats.add(w.seatNo);
        updateSubmittedSeatDots();
      }
    },
    onRoomCleared() {
      state.submittedSeats.clear();
      updateSubmittedSeatDots();
    },
  });
  syncEngine.connect();
  const initialWorks = await syncEngine.loadInitialWorks();
  for (const w of initialWorks) {
    if (w?.seatNo) state.submittedSeats.add(w.seatNo);
  }
  updateSubmittedSeatDots();
}

init().catch((err) => {
  console.error(err);
  showToast('初始化失败，请刷新页面重试', 4000);
});
