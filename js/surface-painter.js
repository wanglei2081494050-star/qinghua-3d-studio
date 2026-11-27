import * as THREE from '../vendor/three.module.js';
import { PATTERNS, PATTERN_MAP } from './patterns-data.js';

export const BASE_COLORS = {
  white: {
    id: 'white',
    label: '白釉底',
    porcelainHex: '#f8f9f5',
    porcelainEdge: '#e9ede6',
    silkHex: '#f8f6f0',
    fabricHex: '#f6f4ec',
    defaultPatternTint: 'blue',
    defaultBrushColor: 'blue',
  },
  blue: {
    id: 'blue',
    label: '蓝釉底',
    porcelainHex: '#1a4a8c',
    porcelainEdge: '#12366b',
    silkHex: '#1f4e8c',
    fabricHex: '#1e4a84',
    defaultPatternTint: 'white',
    defaultBrushColor: 'white',
  },
};

export const BRUSH_PALETTE = {
  darkBlue: '#123a6d',
  blue: '#1d4e8f',
  lightBlue: '#6b95cf',
};

let uidCounter = 1;
export function nextUid(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

/**
 * Loads all Qinghua pattern PNGs and caches crisp blue (original ink) and
 * white (inverted slip glaze keeping full alpha watercolor variation) canvases.
 */
class PatternCacheStore {
  constructor() {
    this.items = new Map();
    this.readyPromise = null;
  }

  preloadAll() {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = Promise.all(
      PATTERNS.map((meta) => this._loadOne(meta))
    ).then(() => this.items);
    return this.readyPromise;
  }

  _loadOne(meta) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const w = img.naturalWidth || meta.width;
        const h = img.naturalHeight || meta.height;

        const blueCanvas = document.createElement('canvas');
        blueCanvas.width = w;
        blueCanvas.height = h;
        const bCtx = blueCanvas.getContext('2d');
        bCtx.drawImage(img, 0, 0, w, h);

        const whiteCanvas = document.createElement('canvas');
        whiteCanvas.width = w;
        whiteCanvas.height = h;
        const wCtx = whiteCanvas.getContext('2d');
        wCtx.drawImage(blueCanvas, 0, 0);
        wCtx.globalCompositeOperation = 'source-in';
        wCtx.fillStyle = '#fbfdff';
        wCtx.fillRect(0, 0, w, h);
        wCtx.globalCompositeOperation = 'source-over';

        this.items.set(meta.id, {
          meta,
          width: w,
          height: h,
          blue: blueCanvas,
          white: whiteCanvas,
        });
        resolve();
      };
      img.onerror = () => reject(new Error(`Failed to load pattern: ${meta.src}`));
      img.src = meta.src;
    });
  }

  getEntry(patternId) {
    return this.items.get(patternId) || null;
  }

  getCanvas(patternId, tint = 'blue') {
    const entry = this.items.get(patternId);
    if (!entry) return null;
    return tint === 'white' ? entry.white : entry.blue;
  }
}

export const PatternCache = new PatternCacheStore();

/**
 * Manages the 2D texture canvas, stickers, vector paint strokes, and Three.js
 * CanvasTexture for one independently decoratable 3D surface part.
 */
export class SurfacePart {
  constructor(opts) {
    this.partId = opts.partId;
    this.label = opts.label || opts.partId;
    this.width = opts.width || 1024;
    this.height = opts.height || 1024;
    this.materialType = opts.materialType || 'porcelain'; // porcelain | silk | fabric
    this.wrapU = Boolean(opts.wrapU);
    this.radiusAtV = opts.radiusAtV || null;
    this.meridianLength = opts.meridianLength || 1;
    this.baseScaleFactor = opts.baseScaleFactor || 0.24;
    this.uvBounds = opts.uvBounds || { uMin: 0.04, uMax: 0.96, vMin: 0.04, vMax: 0.96 };

    this.baseColor = 'white';
    this.stickers = [];
    this.strokes = [];

    this.displayCanvas = document.createElement('canvas');
    this.displayCanvas.width = this.width;
    this.displayCanvas.height = this.height;
    this.displayCtx = this.displayCanvas.getContext('2d');

    this.strokeCanvas = document.createElement('canvas');
    this.strokeCanvas.width = this.width;
    this.strokeCanvas.height = this.height;
    this.strokeCtx = this.strokeCanvas.getContext('2d');

    this._baseLayerCache = new Map();

    this.texture = new THREE.CanvasTexture(this.displayCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.wrapS = this.wrapU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;

    this.composite(null, false);
  }

  _getBaseLayer(colorKey) {
    if (this._baseLayerCache.has(colorKey)) {
      return this._baseLayerCache.get(colorKey);
    }
    const c = document.createElement('canvas');
    c.width = this.width;
    c.height = this.height;
    const ctx = c.getContext('2d');
    const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;

    if (this.materialType === 'porcelain') {
      const grad = ctx.createLinearGradient(0, 0, 0, this.height);
      grad.addColorStop(0, cfg.porcelainHex);
      grad.addColorStop(0.55, cfg.porcelainHex);
      grad.addColorStop(1, cfg.porcelainEdge);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (this.materialType === 'silk') {
      ctx.fillStyle = cfg.silkHex;
      ctx.fillRect(0, 0, this.width, this.height);
      // Subtle silk cross-weave grain
      ctx.strokeStyle = colorKey === 'blue' ? 'rgba(255,255,255,0.032)' : 'rgba(29,78,143,0.025)';
      ctx.lineWidth = 1;
      for (let y = 0; y < this.height; y += 6) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
        ctx.stroke();
      }
      for (let x = 0; x < this.width; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = cfg.fabricHex;
      ctx.fillRect(0, 0, this.width, this.height);
      // Fine canvas weave pattern
      const tile = document.createElement('canvas');
      tile.width = 16;
      tile.height = 16;
      const tCtx = tile.getContext('2d');
      tCtx.fillStyle = colorKey === 'blue' ? 'rgba(255,255,255,0.035)' : 'rgba(120,108,86,0.032)';
      tCtx.fillRect(0, 0, 8, 2);
      tCtx.fillRect(8, 8, 8, 2);
      tCtx.fillStyle = colorKey === 'blue' ? 'rgba(8,22,48,0.06)' : 'rgba(120,108,86,0.024)';
      tCtx.fillRect(0, 0, 2, 8);
      tCtx.fillRect(8, 8, 2, 8);
      const pat = ctx.createPattern(tile, 'repeat');
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    this._baseLayerCache.set(colorKey, c);
    return c;
  }

  /**
   * Computes horizontal aspect compensation on curved surfaces of revolution so
   * motifs and round brush strokes remain circular in 3D world space.
   */
  getAspectComp(v) {
    if (!this.radiusAtV) return 1;
    const r = Math.max(0.14, this.radiusAtV(clamp(v, 0, 1)));
    const circumference = 2 * Math.PI * r;
    // worldPerU / worldPerV mapped into canvas pixel ratio
    return (this.meridianLength / circumference) * (this.width / this.height);
  }

  getStickerPixelSize(sticker) {
    const entry = PatternCache.getEntry(sticker.patternId);
    const meta = PATTERN_MAP[sticker.patternId];
    const wSrc = entry ? entry.width : (meta ? meta.width : 512);
    const hSrc = entry ? entry.height : (meta ? meta.height : 512);

    if (sticker.isWrappedRing) {
      const baseRingH = this.height * 0.095 * sticker.scale;
      return {
        drawW: this.width,
        drawH: baseRingH,
        aspectComp: 1,
      };
    }

    const minDim = Math.min(this.width, this.height);
    const targetMax = minDim * this.baseScaleFactor * sticker.scale;
    const maxSrc = Math.max(wSrc, hSrc);
    const drawH = (hSrc / maxSrc) * targetMax;
    const rawW = (wSrc / maxSrc) * targetMax;
    const aspectComp = this.getAspectComp(sticker.v);
    return {
      drawW: rawW * aspectComp,
      drawH,
      aspectComp,
    };
  }

  setBaseColor(colorKey, updateAutoStickers = true) {
    this.baseColor = colorKey === 'blue' ? 'blue' : 'white';
    if (updateAutoStickers) {
      const targetTint = BASE_COLORS[this.baseColor].defaultPatternTint;
      for (const s of this.stickers) {
        if (s.autoTint !== false) {
          s.tint = targetTint;
        }
      }
    }
  }

  addSticker({ patternId, u = 0.5, v = 0.5, scale = 1, rotation = 0, flipX = false, tint, autoTint = true, isWrappedRing = false }) {
    const sticker = {
      id: nextUid('stk'),
      patternId,
      u: this.wrapU ? ((u % 1) + 1) % 1 : clamp(u, 0.02, 0.98),
      v: clamp(v, 0.04, 0.96),
      scale: clamp(scale, 0.2, 2.6),
      rotation,
      flipX: Boolean(flipX),
      tint: tint || BASE_COLORS[this.baseColor].defaultPatternTint,
      autoTint: Boolean(autoTint),
      isWrappedRing: Boolean(isWrappedRing),
    };
    this.stickers.push(sticker);
    return sticker;
  }

  getStickerById(id) {
    return this.stickers.find((s) => s.id === id) || null;
  }

  removeSticker(id) {
    const idx = this.stickers.findIndex((s) => s.id === id);
    if (idx !== -1) {
      this.stickers.splice(idx, 1);
      return true;
    }
    return false;
  }

  hitTestSticker(u, v) {
    const px = u * this.width;
    const py = (1 - v) * this.height;

    for (let i = this.stickers.length - 1; i >= 0; i -= 1) {
      const s = this.stickers[i];
      const { drawW, drawH } = this.getStickerPixelSize(s);
      const sy = (1 - s.v) * this.height;

      if (s.isWrappedRing) {
        if (Math.abs(py - sy) <= Math.max(drawH * 0.6, 22)) {
          return s;
        }
        continue;
      }

      const sx = s.u * this.width;
      let dx = px - sx;
      if (this.wrapU) {
        if (dx > this.width / 2) dx -= this.width;
        if (dx < -this.width / 2) dx += this.width;
      }
      const dy = py - sy;

      const rad = -(s.rotation || 0) * (Math.PI / 180);
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;

      const halfW = Math.max(drawW / 2 + 16, 28);
      const halfH = Math.max(drawH / 2 + 16, 28);
      if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) {
        return s;
      }
    }
    return null;
  }

  beginStroke(tool, color, size, u, v) {
    const validColor = BRUSH_PALETTE[color] ? color : 'blue';
    const stroke = {
      id: nextUid('str'),
      tool: tool === 'eraser' ? 'eraser' : 'brush',
      color: validColor,
      size: clamp(size, 2, 60),
      points: [[round4(u), round4(v)]],
    };
    this.strokes.push(stroke);
    this._drawStrokeDot(stroke, u, v);
    return stroke;
  }

  extendStroke(stroke, u, v) {
    const pts = stroke.points;
    const prev = pts[pts.length - 1];
    const nu = round4(u);
    const nv = round4(v);
    if (Math.abs(nu - prev[0]) < 0.0004 && Math.abs(nv - prev[1]) < 0.0004) return false;
    pts.push([nu, nv]);
    this._drawStrokeSegment(stroke, prev[0], prev[1], nu, nv);
    return true;
  }

  _strokePixelRadius(stroke, v) {
    const scaleFactor = this.height / 1024;
    const ry = Math.max(1.5, (stroke.size * 0.52) * scaleFactor);
    const rx = ry * this.getAspectComp(v);
    return { rx, ry };
  }

  _drawStrokeDot(stroke, u, v) {
    const ctx = this.strokeCtx;
    const { rx, ry } = this._strokePixelRadius(stroke, v);
    const x = u * this.width;
    const y = (1 - v) * this.height;
    const offsets = this.wrapU ? [0, -this.width, this.width] : [0];

    ctx.save();
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = BRUSH_PALETTE[stroke.color] || BRUSH_PALETTE.blue;
    }

    for (const ox of offsets) {
      ctx.beginPath();
      ctx.ellipse(x + ox, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawStrokeSegment(stroke, u0, v0, u1, v1) {
    let du = u1 - u0;
    if (this.wrapU) {
      if (du > 0.5) du -= 1;
      if (du < -0.5) du += 1;
    } else if (Math.abs(du) > 0.35 || Math.abs(v1 - v0) > 0.35) {
      // Prevent accidental cross-UV teleport line
      this._drawStrokeDot(stroke, u1, v1);
      return;
    }

    const dv = v1 - v0;
    const distPx = Math.hypot(du * this.width, dv * this.height);
    const { ry } = this._strokePixelRadius(stroke, (v0 + v1) * 0.5);
    const stepPx = Math.max(1.5, ry * 0.35);
    const steps = Math.max(1, Math.ceil(distPx / stepPx));

    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const u = this.wrapU ? (((u0 + du * t) % 1) + 1) % 1 : u0 + du * t;
      const v = v0 + dv * t;
      this._drawStrokeDot(stroke, u, v);
    }
  }

  redrawStrokes() {
    this.strokeCtx.clearRect(0, 0, this.width, this.height);
    for (const stroke of this.strokes) {
      if (!stroke.points || stroke.points.length === 0) continue;
      const [u0, v0] = stroke.points[0];
      this._drawStrokeDot(stroke, u0, v0);
      for (let i = 1; i < stroke.points.length; i += 1) {
        const [pu, pv] = stroke.points[i - 1];
        const [nu, nv] = stroke.points[i];
        this._drawStrokeSegment(stroke, pu, pv, nu, nv);
      }
    }
  }

  composite(selectedStickerId = null, showSelection = true) {
    const ctx = this.displayCtx;
    const baseLayer = this._getBaseLayer(this.baseColor);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.drawImage(baseLayer, 0, 0);

    // Draw stickers
    for (const s of this.stickers) {
      const patCanvas = PatternCache.getCanvas(s.patternId, s.tint || 'blue');
      if (!patCanvas) continue;

      const { drawW, drawH } = this.getStickerPixelSize(s);
      const sy = (1 - s.v) * this.height;

      if (s.isWrappedRing) {
        // Seamless horizontal band tiling across full circumference
        const tileAspect = patCanvas.width / Math.max(1, patCanvas.height);
        const tileW = Math.max(40, drawH * tileAspect);
        const count = Math.max(1, Math.round(this.width / tileW));
        const exactTileW = this.width / count;
        ctx.save();
        for (let k = 0; k < count; k += 1) {
          ctx.drawImage(patCanvas, k * exactTileW, sy - drawH / 2, exactTileW + 0.8, drawH);
        }
        ctx.restore();
        continue;
      }

      const sx = s.u * this.width;
      const offsets = this.wrapU ? [0, -this.width, this.width] : [0];
      const rad = (s.rotation || 0) * (Math.PI / 180);

      for (const ox of offsets) {
        const cx = sx + ox;
        if (cx + drawW < -40 || cx - drawW > this.width + 40) continue;
        ctx.save();
        ctx.translate(cx, sy);
        if (rad) ctx.rotate(rad);
        if (s.flipX) ctx.scale(-1, 1);
        ctx.drawImage(patCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }
    }

    // Draw freehand strokes layer
    ctx.drawImage(this.strokeCanvas, 0, 0);

    // Draw selection dashed box
    if (showSelection && selectedStickerId) {
      const sel = this.getStickerById(selectedStickerId);
      if (sel) {
        const { drawW, drawH } = this.getStickerPixelSize(sel);
        const sy = (1 - sel.v) * this.height;
        const pad = 10;

        ctx.save();
        ctx.strokeStyle = '#c43e2d';
        ctx.lineWidth = Math.max(3, this.height * 0.0038);
        ctx.setLineDash([12, 8]);

        if (sel.isWrappedRing) {
          ctx.strokeRect(4, sy - drawH / 2 - pad, this.width - 8, drawH + pad * 2);
        } else {
          const sx = sel.u * this.width;
          const offsets = this.wrapU ? [0, -this.width, this.width] : [0];
          const rad = (sel.rotation || 0) * (Math.PI / 180);
          for (const ox of offsets) {
            const cx = sx + ox;
            if (cx + drawW < -40 || cx - drawW > this.width + 40) continue;
            ctx.save();
            ctx.translate(cx, sy);
            if (rad) ctx.rotate(rad);
            ctx.strokeRect(-drawW / 2 - pad, -drawH / 2 - pad, drawW + pad * 2, drawH + pad * 2);

            // Corner dots
            ctx.setLineDash([]);
            ctx.fillStyle = '#c43e2d';
            const corners = [
              [-drawW / 2 - pad, -drawH / 2 - pad],
              [drawW / 2 + pad, -drawH / 2 - pad],
              [-drawW / 2 - pad, drawH / 2 + pad],
              [drawW / 2 + pad, drawH / 2 + pad],
            ];
            const dotR = Math.max(5, this.height * 0.006);
            for (const [qx, qy] of corners) {
              ctx.beginPath();
              ctx.arc(qx, qy, dotR, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }

    this.texture.needsUpdate = true;
  }

  clearAll() {
    this.stickers = [];
    this.strokes = [];
    this.strokeCtx.clearRect(0, 0, this.width, this.height);
    this.composite(null, false);
  }

  serialize() {
    return {
      partId: this.partId,
      baseColor: this.baseColor,
      stickers: this.stickers.map((s) => ({
        id: s.id,
        patternId: s.patternId,
        u: round4(s.u),
        v: round4(s.v),
        scale: round4(s.scale),
        rotation: Math.round(s.rotation || 0),
        flipX: Boolean(s.flipX),
        tint: s.tint,
        autoTint: s.autoTint !== false,
        isWrappedRing: Boolean(s.isWrappedRing),
      })),
      strokes: this.strokes.map((st) => ({
        id: st.id,
        tool: st.tool,
        color: st.color,
        size: st.size,
        points: st.points.map(([u, v]) => [round4(u), round4(v)]),
      })),
    };
  }

  loadState(state, selectedId = null, showSelection = false) {
    if (!state) {
      this.clearAll();
      return;
    }
    this.baseColor = state.baseColor === 'blue' ? 'blue' : 'white';
    this.stickers = (state.stickers || []).map((s) => ({
      ...s,
      autoTint: s.autoTint !== false,
      isWrappedRing: Boolean(s.isWrappedRing),
    }));
    this.strokes = (state.strokes || []).map((st) => ({
      ...st,
      points: (st.points || []).map(([u, v]) => [u, v]),
    }));
    this.redrawStrokes();
    this.composite(selectedId, showSelection);
  }

  dispose() {
    this.texture.dispose();
  }
}

/**
 * Multi-step undo/redo history stack across an object's SurfaceParts + baseColor.
 */
export class HistoryManager {
  constructor(maxSteps = 50) {
    this.maxSteps = maxSteps;
    this.undoStack = [];
    this.redoStack = [];
  }

  reset(initialSnapshot) {
    this.undoStack = initialSnapshot ? [JSON.stringify(initialSnapshot)] : [];
    this.redoStack = [];
  }

  push(snapshot) {
    const json = JSON.stringify(snapshot);
    if (this.undoStack.length > 0 && this.undoStack[this.undoStack.length - 1] === json) {
      return;
    }
    this.undoStack.push(json);
    if (this.undoStack.length > this.maxSteps) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  canUndo() {
    return this.undoStack.length > 1;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (!this.canUndo()) return null;
    const current = this.undoStack.pop();
    this.redoStack.push(current);
    return JSON.parse(this.undoStack[this.undoStack.length - 1]);
  }

  redo() {
    if (!this.canRedo()) return null;
    const next = this.redoStack.pop();
    this.undoStack.push(next);
    return JSON.parse(next);
  }
}
