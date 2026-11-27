import { OBJECT_MAP, createObjectInstance } from './models-3d.js';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Rebuilds a full interactive 3D model instance from serialized sceneData.
 */
export function buildModelFromSnapshot(objectId, baseColor, sceneData) {
  const model = createObjectInstance(objectId);
  const color = baseColor === 'blue' ? 'blue' : 'white';
  const partStateMap = new Map();

  for (const ps of sceneData?.parts || []) {
    partStateMap.set(ps.partId, ps);
  }

  for (const part of model.parts) {
    const saved = partStateMap.get(part.partId);
    if (saved) {
      part.loadState({ ...saved, baseColor: color }, null, false);
    } else {
      part.setBaseColor(color, false);
      part.composite(null, false);
    }
  }
  model.onBaseColorChange(color);
  return model;
}

/**
 * Renders a high-resolution Qinghua double-bordered dual-view (Front + Back)
 * PNG card from any active StudioViewport.
 */
export async function renderDualViewCard(viewport, objectId, baseColor, { caption = '青花小设计师 · 3D作品卡', subCaption = '' } = {}) {
  const meta = OBJECT_MAP[objectId] || OBJECT_MAP.vase;
  const frontData = viewport.capturePose(meta.defaultCam.pos, meta.defaultCam.target, {
    width: 720,
    height: 720,
    hideShadow: true,
    mime: 'image/png',
  });
  const backData = viewport.capturePose(meta.backCam.pos, meta.backCam.target, {
    width: 720,
    height: 720,
    hideShadow: true,
    mime: 'image/png',
  });

  const [frontImg, backImg] = await Promise.all([loadImage(frontData), loadImage(backData)]);

  const W = 1600;
  const H = 960;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Rice-paper background
  ctx.fillStyle = '#f6f7f2';
  ctx.fillRect(0, 0, W, H);

  // Outer Qinghua double border
  ctx.strokeStyle = '#8fb0dd';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = '#1d4e8f';
  ctx.lineWidth = 6;
  ctx.strokeRect(38, 38, W - 76, H - 76);

  // Header
  ctx.fillStyle = '#123a6d';
  ctx.font = 'bold 40px "STKaiti", "KaiTi", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.fillText(caption, W / 2, 106);

  ctx.fillStyle = '#3f6fb5';
  ctx.font = '24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(subCaption || meta.name, W / 2, 146);

  // Side-by-side stage boxes
  const drawSlot = (img, x, label) => {
    const boxW = 680;
    const boxH = 680;
    const boxY = 180;

    const grad = ctx.createRadialGradient(x + boxW / 2, boxY + boxH / 2, 40, x + boxW / 2, boxY + boxH / 2, 360);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#eaf0f8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, boxY, boxW, boxH, 22);
    ctx.fill();

    ctx.strokeStyle = '#c8d7ec';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.drawImage(img, x + 20, boxY + 12, boxW - 40, boxH - 40);

    ctx.fillStyle = '#1d4e8f';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(label, x + boxW / 2, boxY + boxH + 42);
  };

  drawSlot(frontImg, 96, '正面视图');
  drawSlot(backImg, 824, '背面视图');

  return c.toDataURL('image/png');
}

/**
 * Generates compact front + back thumbnails for submission cards.
 */
export function captureSubmissionThumbs(viewport, objectId) {
  const meta = OBJECT_MAP[objectId] || OBJECT_MAP.vase;
  const thumbFront = viewport.capturePose(meta.defaultCam.pos, meta.defaultCam.target, {
    width: 380,
    height: 300,
    hideShadow: false,
    mime: 'image/webp',
    quality: 0.78,
  });
  const thumbBack = viewport.capturePose(meta.backCam.pos, meta.backCam.target, {
    width: 380,
    height: 300,
    hideShadow: false,
    mime: 'image/webp',
    quality: 0.78,
  });
  return { thumbFront, thumbBack };
}
