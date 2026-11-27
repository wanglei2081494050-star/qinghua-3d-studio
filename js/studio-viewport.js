import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';

/**
 * Shared Three.js studio viewport used by both the student editor and the
 * teacher 3D inspection modal. Provides porcelain-friendly 4-point lighting,
 * OrbitControls, smooth camera transitions, and transparent snapshot capture.
 */
export class StudioViewport {
  constructor(container, canvas, { autoRotate = false, minDistance = 1.6, maxDistance = 6.5 } = {}) {
    this.container = container;
    this.canvas = canvas;
    this.disposed = false;
    this.animTarget = null;
    this.objectRoot = new THREE.Group();

    this.scene = new THREE.Scene();
    this.scene.add(this.objectRoot);

    const w = Math.max(100, container.clientWidth || 640);
    const h = Math.max(100, container.clientHeight || 520);

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);
    this.camera.position.set(0, 0.25, 3.1);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this._setupLights();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = minDistance;
    this.controls.maxDistance = maxDistance;
    this.controls.minPolarAngle = 0.06;
    this.controls.maxPolarAngle = Math.PI - 0.06;
    this.controls.autoRotate = autoRotate;
    this.controls.autoRotateSpeed = 1.6;

    // Soft studio floor shadow disc
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d');
    const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 120);
    grad.addColorStop(0, 'rgba(22, 48, 86, 0.14)');
    grad.addColorStop(0.55, 'rgba(22, 48, 86, 0.05)');
    grad.addColorStop(1, 'rgba(22, 48, 86, 0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 2.8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = -0.94;
    this.scene.add(this.shadowDisc);

    this._resizeRaf = 0;
    this._resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = requestAnimationFrame(() => this.resize());
    });
    this._resizeObserver.observe(container);

    this._rafId = 0;
    this._tick = this._tick.bind(this);
    this._tick();
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd8e1ee, 1.38);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffdf8, 1.55);
    key.position.set(3.4, 4.6, 4.2);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xedf4fe, 0.95);
    fill.position.set(-3.8, 2.2, 2.8);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xf5f9ff, 1.05);
    rim.position.set(-1.5, 3.2, -4.4);
    this.scene.add(rim);

    // Gentle bottom bounce light so plate undersides stay crisp and legible
    const bounce = new THREE.DirectionalLight(0xffffff, 0.55);
    bounce.position.set(0.4, -3.2, 1.8);
    this.scene.add(bounce);
  }

  setObjectGroup(group, shadowY = -0.92) {
    while (this.objectRoot.children.length > 0) {
      this.objectRoot.remove(this.objectRoot.children[0]);
    }
    if (group) {
      this.objectRoot.add(group);
    }
    this.shadowDisc.position.y = shadowY;
  }

  setCameraImmediate(posArr, targetArr = [0, 0, 0]) {
    this.animTarget = null;
    this.camera.position.set(posArr[0], posArr[1], posArr[2]);
    this.controls.target.set(targetArr[0], targetArr[1], targetArr[2]);
    this.controls.update();
  }

  flyTo(posArr, targetArr = [0, 0, 0], durationMs = 420) {
    this.controls.autoRotate = false;
    const startTarget = this.controls.target.clone();
    const endTarget = new THREE.Vector3(targetArr[0], targetArr[1], targetArr[2]);
    const startOffset = this.camera.position.clone().sub(startTarget);
    const endOffset = new THREE.Vector3(posArr[0], posArr[1], posArr[2]).sub(endTarget);

    const startSph = new THREE.Spherical().setFromVector3(startOffset);
    const endSph = new THREE.Spherical().setFromVector3(endOffset);
    let dTheta = Math.atan2(
      Math.sin(endSph.theta - startSph.theta),
      Math.cos(endSph.theta - startSph.theta)
    );
    // Avoid zero-direction ambiguity on exact 180-degree opposite flips
    if (Math.abs(Math.abs(dTheta) - Math.PI) < 0.001) {
      dTheta = Math.PI;
    }

    this.animTarget = {
      startTarget,
      endTarget,
      startSph,
      endSph,
      dTheta,
      startTime: performance.now(),
      duration: durationMs,
    };
  }

  orbitHorizontalStep(deltaRad, durationMs = 300) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaRad;
    const endOffset = new THREE.Vector3().setFromSpherical(sph);
    const endPos = this.controls.target.clone().add(endOffset);
    this.flyTo([endPos.x, endPos.y, endPos.z], [this.controls.target.x, this.controls.target.y, this.controls.target.z], durationMs);
  }

  resize() {
    if (this.disposed) return;
    const w = Math.max(100, this.container.clientWidth || 640);
    const h = Math.max(100, this.container.clientHeight || 520);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  /**
   * Renders a clean transparent snapshot from a given camera pose without
   * permanently altering the user's current view.
   */
  capturePose(posArr, targetArr, { width = 640, height = 640, hideShadow = false, mime = 'image/png', quality = 0.92 } = {}) {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedAspect = this.camera.aspect;
    const savedSize = new THREE.Vector2();
    this.renderer.getSize(savedSize);
    const savedPR = this.renderer.getPixelRatio();
    const savedAutoRotate = this.controls.autoRotate;
    const savedShadowVis = this.shadowDisc.visible;

    this.controls.autoRotate = false;
    if (hideShadow) this.shadowDisc.visible = false;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(posArr[0], posArr[1], posArr[2]);
    this.camera.lookAt(targetArr[0], targetArr[1], targetArr[2]);
    this.renderer.render(this.scene, this.camera);

    const dataUrl = this.canvas.toDataURL(mime, quality);

    // Restore live viewport state
    this.shadowDisc.visible = savedShadowVis;
    this.controls.autoRotate = savedAutoRotate;
    this.renderer.setPixelRatio(savedPR);
    this.renderer.setSize(savedSize.x, savedSize.y, false);
    this.camera.aspect = savedAspect;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(savedPos);
    this.controls.target.copy(savedTarget);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    return dataUrl;
  }

  _tick() {
    if (this.disposed) return;
    this._rafId = requestAnimationFrame(this._tick);

    if (this.animTarget) {
      const a = this.animTarget;
      const now = performance.now();
      const rawT = Math.min(1, (now - a.startTime) / a.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);

      const curTarget = new THREE.Vector3().lerpVectors(a.startTarget, a.endTarget, ease);
      const curSph = new THREE.Spherical(
        a.startSph.radius + (a.endSph.radius - a.startSph.radius) * ease,
        a.startSph.phi + (a.endSph.phi - a.startSph.phi) * ease,
        a.startSph.theta + a.dTheta * ease
      );
      const offset = new THREE.Vector3().setFromSpherical(curSph);

      this.controls.target.copy(curTarget);
      this.camera.position.copy(curTarget).add(offset);
      const prevDamping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamping;

      if (rawT >= 1) {
        this.animTarget = null;
      }
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._rafId);
    cancelAnimationFrame(this._resizeRaf);
    this._resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
