/**
 * "Put into Daily Life" (放进生活里) interactive mockup preview.
 * Renders a self-contained Chinese-aesthetic scene illustration matching the active
 * 3D object and lets students drag & resize their live 3D creation inside the scene.
 */

const SCENE_CONFIGS = {
  vase: {
    title: '月窗案几上的青花玉壶春瓶',
    hint: '拖动青花瓶摆到木案几上，滚轮或右下角滑块可调节大小',
    defaultX: 0.50,
    defaultY: 0.56,
    defaultScale: 0.44,
    drawBackground(ctx, W, H) {
      // Soft rice-paper wall
      const wall = ctx.createLinearGradient(0, 0, 0, H);
      wall.addColorStop(0, '#f4f1e8');
      wall.addColorStop(0.72, '#eae4d6');
      wall.addColorStop(1, '#dfd6c4');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, W, H);

      // Moon window arch with soft courtyard foliage silhouette
      ctx.save();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.39, H * 0.30, 0, Math.PI * 2);
      ctx.fillStyle = '#dce7ee';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#6c492c';
      ctx.stroke();

      ctx.clip();
      // Distant misty hill & bamboo inside moon window
      ctx.fillStyle = '#c5d7e3';
      ctx.beginPath();
      ctx.moveTo(W * 0.25, H * 0.58);
      ctx.quadraticCurveTo(W * 0.44, H * 0.42, W * 0.62, H * 0.53);
      ctx.quadraticCurveTo(W * 0.72, H * 0.46, W * 0.80, H * 0.58);
      ctx.lineTo(W * 0.80, H * 0.75);
      ctx.lineTo(W * 0.25, H * 0.75);
      ctx.fill();

      // Delicate bamboo stalks
      ctx.strokeStyle = '#6d8b7d';
      ctx.lineWidth = 4;
      for (const bx of [W * 0.37, W * 0.40, W * 0.64]) {
        ctx.beginPath();
        ctx.moveTo(bx, H * 0.7);
        ctx.quadraticCurveTo(bx - 12, H * 0.4, bx + 6, H * 0.12);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle window lattice bars
      ctx.strokeStyle = 'rgba(108, 73, 44, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 - H * 0.28, H * 0.39);
      ctx.lineTo(W * 0.5 + H * 0.28, H * 0.39);
      ctx.stroke();

      // Traditional dark rosewood table (案几)
      const tableY = H * 0.70;
      const wood = ctx.createLinearGradient(0, tableY, 0, H);
      wood.addColorStop(0, '#805232');
      wood.addColorStop(0.16, '#643d22');
      wood.addColorStop(1, '#472a16');
      ctx.fillStyle = wood;
      ctx.fillRect(0, tableY, W, H - tableY);

      ctx.fillStyle = '#976642';
      ctx.fillRect(0, tableY, W, 14);
      // Table apron border
      ctx.fillStyle = '#53311a';
      ctx.fillRect(0, tableY + 46, W, 12);

      // Decorative scroll & teacup prop on side
      ctx.fillStyle = '#d8cfb8';
      ctx.beginPath();
      ctx.ellipse(W * 0.22, tableY + 34, 62, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d4e8f';
      ctx.fillRect(W * 0.20, tableY + 21, 14, 26);

      // Rosewood vase coaster mat in center
      ctx.fillStyle = '#3d2211';
      ctx.beginPath();
      ctx.ellipse(W * 0.5, tableY + 34, 125, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  bowl: {
    title: '中式茶席餐桌上的青花宫碗',
    hint: '拖动青花碗摆在茶席竹垫上，可随时切换正面或俯视角度',
    defaultX: 0.50,
    defaultY: 0.62,
    defaultScale: 0.42,
    drawBackground(ctx, W, H) {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#efeae0');
      bg.addColorStop(0.45, '#e6decb');
      bg.addColorStop(1, '#c8a679');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Wooden dining tabletop
      const topY = H * 0.42;
      const table = ctx.createLinearGradient(0, topY, 0, H);
      table.addColorStop(0, '#c29969');
      table.addColorStop(1, '#9e7448');
      ctx.fillStyle = table;
      ctx.fillRect(0, topY, W, H - topY);

      // Woven bamboo table runner
      ctx.fillStyle = '#efe5d0';
      ctx.fillRect(W * 0.16, topY + 38, W * 0.68, H * 0.46);
      ctx.strokeStyle = '#97744a';
      ctx.lineWidth = 4;
      ctx.strokeRect(W * 0.16, topY + 38, W * 0.68, H * 0.46);

      // Bamboo chopsticks on right
      ctx.strokeStyle = '#5e3c20';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(W * 0.72, topY + 75);
      ctx.lineTo(W * 0.76, H * 0.85);
      ctx.moveTo(W * 0.74, topY + 75);
      ctx.lineTo(W * 0.785, H * 0.85);
      ctx.stroke();

      // Soft indigo coaster under bowl
      ctx.fillStyle = 'rgba(29, 78, 143, 0.14)';
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.73, 145, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  plate: {
    title: '雅致餐席上的青花圆盘',
    hint: '拖动青花圆盘摆入餐席中央，可调节大小观赏效果',
    defaultX: 0.50,
    defaultY: 0.60,
    defaultScale: 0.46,
    drawBackground(ctx, W, H) {
      SCENE_CONFIGS.bowl.drawBackground(ctx, W, H);
    },
  },
  fan: {
    title: '古风书案屏风前的青花团扇',
    hint: '拖动团扇摆放到书案或画架旁，正反面均可展示',
    defaultX: 0.50,
    defaultY: 0.52,
    defaultScale: 0.54,
    drawBackground(ctx, W, H) {
      // Warm silk screen backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#f3efe5');
      bg.addColorStop(1, '#e2dacb');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Folding screen panels
      ctx.strokeStyle = '#b99c74';
      ctx.lineWidth = 5;
      for (let i = 1; i <= 3; i += 1) {
        const px = W * (0.25 * i);
        ctx.beginPath();
        ctx.moveTo(px, 28);
        ctx.lineTo(px, H * 0.76);
        ctx.stroke();
      }
      ctx.strokeRect(36, 28, W - 72, H * 0.74);

      // Subtle ink mountain wash on screen
      ctx.fillStyle = 'rgba(130, 145, 158, 0.16)';
      ctx.beginPath();
      ctx.moveTo(40, H * 0.62);
      ctx.quadraticCurveTo(W * 0.28, H * 0.38, W * 0.52, H * 0.56);
      ctx.quadraticCurveTo(W * 0.75, H * 0.35, W - 40, H * 0.58);
      ctx.lineTo(W - 40, H * 0.74);
      ctx.lineTo(40, H * 0.74);
      ctx.fill();

      // Desk surface
      ctx.fillStyle = '#734b2e';
      ctx.fillRect(0, H * 0.76, W, H * 0.24);
      ctx.fillStyle = '#8b5e3c';
      ctx.fillRect(0, H * 0.76, W, 12);
    },
  },
  pillow: {
    title: '客厅布艺沙发上的青花抱枕',
    hint: '拖动青花抱枕摆放到暖色沙发上，体验居家陈设效果',
    defaultX: 0.50,
    defaultY: 0.52,
    defaultScale: 0.42,
    drawBackground(ctx, W, H) {
      // Warm living room wall
      const wall = ctx.createLinearGradient(0, 0, 0, H);
      wall.addColorStop(0, '#f7f4ec');
      wall.addColorStop(1, '#ece5d6');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, W, H);

      // Framed wall art
      ctx.fillStyle = '#fbfcf9';
      ctx.strokeStyle = '#8c6946';
      ctx.lineWidth = 6;
      ctx.fillRect(W * 0.37, H * 0.08, W * 0.26, H * 0.24);
      ctx.strokeRect(W * 0.37, H * 0.08, W * 0.26, H * 0.24);
      ctx.strokeStyle = '#1d4e8f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W * 0.50, H * 0.20, H * 0.06, 0, Math.PI * 2);
      ctx.stroke();

      // Wooden floor
      ctx.fillStyle = '#cfa97c';
      ctx.fillRect(0, H * 0.78, W, H * 0.22);

      // Cozy linen sofa silhouette
      ctx.fillStyle = '#ded4c2';
      ctx.beginPath();
      ctx.roundRect(W * 0.14, H * 0.36, W * 0.72, H * 0.42, 28);
      ctx.fill();
      ctx.fillStyle = '#d1c5b0';
      ctx.beginPath();
      ctx.roundRect(W * 0.11, H * 0.52, W * 0.10, H * 0.30, 18);
      ctx.roundRect(W * 0.79, H * 0.52, W * 0.10, H * 0.30, 18);
      ctx.fill();
      // Seat cushions
      ctx.fillStyle = '#ebe4d5';
      ctx.beginPath();
      ctx.roundRect(W * 0.19, H * 0.60, W * 0.30, H * 0.17, 14);
      ctx.roundRect(W * 0.51, H * 0.60, W * 0.30, H * 0.17, 14);
      ctx.fill();
    },
  },
  bag: {
    title: '文创展柜与日常随行青花手提包',
    hint: '拖动帆布包摆放到木质展台或桌面，展示自己的文创包设计',
    defaultX: 0.50,
    defaultY: 0.52,
    defaultScale: 0.48,
    drawBackground(ctx, W, H) {
      // Sunlit gallery boutique backdrop
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f5f4ef');
      bg.addColorStop(1, '#e4e8ee');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Sunbeam diagonal tint
      ctx.fillStyle = 'rgba(255, 252, 238, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W * 0.55, 0);
      ctx.lineTo(W * 0.25, H);
      ctx.lineTo(0, H);
      ctx.fill();

      // Display shelf / wooden bench
      ctx.fillStyle = '#b98d5b';
      ctx.fillRect(W * 0.12, H * 0.72, W * 0.76, 26);
      ctx.fillStyle = '#8b633a';
      ctx.fillRect(W * 0.18, H * 0.72 + 26, 28, H * 0.25);
      ctx.fillRect(W * 0.79, H * 0.72 + 26, 28, H * 0.25);

      // Small potted plant accent on left
      ctx.fillStyle = '#e7ecef';
      ctx.fillRect(W * 0.20, H * 0.59, 44, 60);
      ctx.strokeStyle = '#527862';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W * 0.22, H * 0.59);
      ctx.quadraticCurveTo(W * 0.19, H * 0.47, W * 0.25, H * 0.43);
      ctx.moveTo(W * 0.22, H * 0.59);
      ctx.quadraticCurveTo(W * 0.26, H * 0.48, W * 0.29, H * 0.46);
      ctx.stroke();
    },
  },
};

export class ScenePreviewController {
  constructor(elements, getSnapshotFn) {
    this.el = elements;
    this.getSnapshotFn = getSnapshotFn;
    this.objectId = 'vase';
    this.viewSide = 'front';
    this.artImg = null;
    this.artX = 0.5;
    this.artY = 0.55;
    this.artScale = 0.45;
    this.dragging = false;
    this.dragOffset = { x: 0, y: 0 };

    this._bindEvents();
  }

  _bindEvents() {
    const canvas = this.el.canvas;
    const toNorm = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.artImg) return;
      canvas.setPointerCapture(e.pointerId);
      const p = toNorm(e);
      this.dragging = true;
      this.dragOffset.x = this.artX - p.x;
      this.dragOffset.y = this.artY - p.y;
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const p = toNorm(e);
      this.artX = Math.min(0.92, Math.max(0.08, p.x + this.dragOffset.x));
      this.artY = Math.min(0.92, Math.max(0.08, p.y + this.dragOffset.y));
      this.render();
    });

    const endDrag = () => { this.dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.03 : -0.03;
      this.setScale(this.artScale + delta);
    }, { passive: false });

    this.el.scaleRange.addEventListener('input', () => {
      this.setScale(parseFloat(this.el.scaleRange.value));
    });

    this.el.sideBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.viewSide = btn.dataset.side === 'back' ? 'back' : 'front';
        this.el.sideBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this._refreshArtImage();
      });
    });

    this.el.downloadBtn.addEventListener('click', () => {
      this.render();
      const link = document.createElement('a');
      link.download = `青花生活场景_${this.objectId}_${Date.now()}.png`;
      link.href = this.el.canvas.toDataURL('image/png');
      link.click();
    });

    this.el.closeBtn.addEventListener('click', () => this.close());
    this.el.overlay.addEventListener('click', (e) => {
      if (e.target === this.el.overlay) this.close();
    });
  }

  setScale(val) {
    this.artScale = Math.min(0.85, Math.max(0.18, val));
    this.el.scaleRange.value = String(this.artScale);
    this.render();
  }

  open(objectId) {
    this.objectId = objectId;
    this.viewSide = 'front';
    const cfg = SCENE_CONFIGS[objectId] || SCENE_CONFIGS.vase;
    this.artX = cfg.defaultX;
    this.artY = cfg.defaultY;
    this.artScale = cfg.defaultScale;
    this.el.scaleRange.value = String(this.artScale);
    this.el.title.textContent = cfg.title;
    this.el.hint.textContent = cfg.hint;
    this.el.sideBtns.forEach((b) => b.classList.toggle('active', b.dataset.side === 'front'));
    this.el.overlay.classList.add('open');
    this._refreshArtImage();
  }

  close() {
    this.el.overlay.classList.remove('open');
  }

  _refreshArtImage() {
    const dataUrl = this.getSnapshotFn(this.viewSide);
    const img = new Image();
    img.onload = () => {
      this.artImg = img;
      this.render();
    };
    img.src = dataUrl;
  }

  render() {
    const canvas = this.el.canvas;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const cfg = SCENE_CONFIGS[this.objectId] || SCENE_CONFIGS.vase;

    ctx.clearRect(0, 0, W, H);
    cfg.drawBackground(ctx, W, H);

    if (this.artImg) {
      const drawH = H * this.artScale;
      const aspect = this.artImg.naturalWidth / Math.max(1, this.artImg.naturalHeight);
      const drawW = drawH * aspect;
      const cx = this.artX * W;
      const cy = this.artY * H;

      ctx.save();
      ctx.shadowColor = 'rgba(20, 35, 60, 0.25)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 12;
      ctx.drawImage(this.artImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
      ctx.restore();
    }
  }
}
