import * as THREE from '../vendor/three.module.js';
import { SurfacePart, BASE_COLORS } from './surface-painter.js';

export const OBJECT_CATALOG = [
  {
    id: 'vase',
    name: '玉壶春瓶',
    shortName: '花瓶',
    subtitle: '白瓷 / 霁蓝釉 · 360°环绕器身',
    materialType: 'porcelain',
    defaultCam: { pos: [0, 0.18, 3.05], target: [0, 0.02, 0] },
    backCam: { pos: [0, 0.18, -3.05], target: [0, 0.02, 0] },
  },
  {
    id: 'bowl',
    name: '敞口宫碗',
    shortName: '瓷碗',
    subtitle: '外壁与碗心均可独立绘纹',
    materialType: 'porcelain',
    defaultCam: { pos: [0, 0.85, 2.75], target: [0, -0.02, 0] },
    backCam: { pos: [0, 0.85, -2.75], target: [0, -0.02, 0] },
    topCam: { pos: [0, 2.65, 0.55], target: [0, 0, 0] },
  },
  {
    id: 'plate',
    name: '青花圆盘',
    shortName: '圆盘',
    subtitle: '盘心正面与盘底背面皆可装饰',
    materialType: 'porcelain',
    defaultCam: { pos: [0, 2.35, 2.05], target: [0, 0.02, 0] },
    backCam: { pos: [0, -2.35, 2.05], target: [0, 0.0, 0] },
  },
  {
    id: 'fan',
    name: '竹柄团扇',
    shortName: '团扇',
    subtitle: '双面丝绢扇面 · 竹框木柄蓝流苏',
    materialType: 'silk',
    defaultCam: { pos: [0, -0.18, 4.25], target: [0, -0.22, 0] },
    backCam: { pos: [0, -0.18, -4.25], target: [0, -0.22, 0] },
  },
  {
    id: 'pillow',
    name: '方正抱枕',
    shortName: '抱枕',
    subtitle: '饱满棉麻枕面 · 正反两面双面创作',
    materialType: 'fabric',
    defaultCam: { pos: [0, 0.06, 3.45], target: [0, 0, 0] },
    backCam: { pos: [0, 0.06, -3.45], target: [0, 0, 0] },
  },
  {
    id: 'bag',
    name: '木珠帆布包',
    shortName: '手提包',
    subtitle: '渐变木珠提手 · 正反包面独立绘纹',
    materialType: 'fabric',
    defaultCam: { pos: [0, 0.16, 3.70], target: [0, 0.12, 0] },
    backCam: { pos: [0, 0.16, -3.70], target: [0, 0.12, 0] },
  },
];

export const OBJECT_MAP = Object.fromEntries(OBJECT_CATALOG.map((o) => [o.id, o]));

function makeSurfaceMaterial(materialType, mapTexture) {
  if (materialType === 'porcelain') {
    return new THREE.MeshPhysicalMaterial({
      map: mapTexture,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08,
      reflectivity: 0.75,
    });
  }
  if (materialType === 'silk') {
    return new THREE.MeshPhysicalMaterial({
      map: mapTexture,
      roughness: 0.65,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.5,
      clearcoat: 0.04,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    map: mapTexture,
    roughness: 0.84,
    metalness: 0.0,
    sheen: 0.28,
    sheenRoughness: 0.72,
  });
}

function makeAccentPorcelainMaterial(baseColor = 'white') {
  const cfg = BASE_COLORS[baseColor] || BASE_COLORS.white;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cfg.porcelainHex),
    roughness: 0.15,
    metalness: 0.02,
    clearcoat: 0.86,
    clearcoatRoughness: 0.08,
  });
}

function makeAccentFabricMaterial(baseColor = 'white') {
  const cfg = BASE_COLORS[baseColor] || BASE_COLORS.white;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cfg.fabricHex),
    roughness: 0.85,
    sheen: 0.25,
    sheenRoughness: 0.75,
  });
}

/**
 * Samples a smooth Catmull-Rom spline of [r, y] 2D profile points.
 */
function sampleProfile(controlPts, segments = 80) {
  const curve = new THREE.SplineCurve(controlPts.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(segments);
  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += pts[i].distanceTo(pts[i - 1]);
    cumLen.push(total);
  }
  const vList = cumLen.map((l) => (total > 0 ? l / total : 0));

  function radiusAtV(v) {
    const tv = Math.min(1, Math.max(0, v));
    for (let i = 1; i < vList.length; i += 1) {
      if (tv <= vList[i]) {
        const span = Math.max(1e-6, vList[i] - vList[i - 1]);
        const t = (tv - vList[i - 1]) / span;
        return pts[i - 1].x * (1 - t) + pts[i].x * t;
      }
    }
    return pts[pts.length - 1].x;
  }

  return { pts, vList, totalLength: total, radiusAtV };
}

/**
 * Builds an outward-facing (or inward-facing) surface of revolution with
 * arc-length normalized V and seam at -Z (u=0/1), front at +Z (u=0.5).
 */
function buildLatheGeometry(sampled, radialSegs = 96, inward = false) {
  const { pts, vList } = sampled;
  const rows = pts.length;
  const cols = radialSegs + 1;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv < rows; iv += 1) {
    const r = pts[iv].x;
    const y = pts[iv].y;
    const v = vList[iv];
    for (let iu = 0; iu < cols; iu += 1) {
      const u = iu / radialSegs;
      const theta = (u - 0.5) * Math.PI * 2;
      const x = r * Math.sin(theta);
      const z = r * Math.cos(theta);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < rows - 1; iv += 1) {
    for (let iu = 0; iu < radialSegs; iu += 1) {
      const a = iv * cols + iu;
      const b = iv * cols + (iu + 1);
      const c = (iv + 1) * cols + (iu + 1);
      const d = (iv + 1) * cols + iu;
      if (inward) {
        indices.push(a, c, b, a, d, c);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a polar dish/bowl basin geometry from center r=0 out to rim,
 * with planar UV projection so motifs on the plate/bowl center never distort.
 */
function buildPolarDishGeometry(sampled, radialSegs = 96, { flipDown = false, uvRadius = 1.0 } = {}) {
  const { pts } = sampled;
  const rows = pts.length;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ir = 0; ir < rows; ir += 1) {
    const r = pts[ir].x;
    const y = pts[ir].y;
    for (let it = 0; it < cols; it += 1) {
      const theta = (it / radialSegs) * Math.PI * 2;
      const x = r * Math.sin(theta);
      const z = r * Math.cos(theta);
      positions.push(x, y, z);
      const u = 0.5 + 0.47 * (x / uvRadius);
      const v = flipDown
        ? 0.5 + 0.47 * (z / uvRadius)
        : 0.5 - 0.47 * (z / uvRadius);
      uvs.push(u, v);
    }
  }

  for (let ir = 0; ir < rows - 1; ir += 1) {
    for (let it = 0; it < radialSegs; it += 1) {
      const a = ir * cols + it;
      const b = (ir + 1) * cols + it;
      const c = (ir + 1) * cols + (it + 1);
      const d = ir * cols + (it + 1);
      if (flipDown) {
        indices.push(a, c, b);
        if (ir > 0) indices.push(a, d, c);
      } else {
        indices.push(a, b, c);
        if (ir > 0) indices.push(a, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/* ============================================================
 * 1. VASE (玉壶春瓶)
 * ============================================================ */
function createVaseModel() {
  const group = new THREE.Group();
  const baseColorSync = [];

  // Smooth Yuhuchunping outer curve matching photo 4
  const outerProfile = sampleProfile([
    [0.33, -0.78],
    [0.44, -0.71],
    [0.64, -0.56],
    [0.72, -0.32],
    [0.63, -0.02],
    [0.38, 0.25],
    [0.21, 0.50],
    [0.22, 0.68],
    [0.30, 0.80],
    [0.37, 0.87],
  ], 84);

  const bodyPart = new SurfacePart({
    partId: 'body',
    label: '瓶身外壁',
    width: 2048,
    height: 1536,
    materialType: 'porcelain',
    wrapU: true,
    radiusAtV: outerProfile.radiusAtV,
    meridianLength: outerProfile.totalLength,
    baseScaleFactor: 0.24,
  });

  const bodyMesh = new THREE.Mesh(
    buildLatheGeometry(outerProfile, 96, false),
    makeSurfaceMaterial('porcelain', bodyPart.texture)
  );
  bodyMesh.userData.decoratable = true;
  bodyMesh.userData.part = bodyPart;
  group.add(bodyMesh);

  // Inner throat (glazed same as base color)
  const innerProfile = sampleProfile([
    [0.14, 0.40],
    [0.18, 0.56],
    [0.24, 0.74],
    [0.34, 0.865],
    [0.37, 0.87],
  ], 32);
  const glazeMat = makeAccentPorcelainMaterial('white');
  baseColorSync.push({ mat: glazeMat, type: 'porcelain' });

  const lipInnerMesh = new THREE.Mesh(
    buildLatheGeometry(innerProfile, 72, true),
    glazeMat
  );
  lipInnerMesh.userData.decoratable = false;
  group.add(lipInnerMesh);

  // Dark deep throat interior disk
  const throatSeal = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 36),
    new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.9 })
  );
  throatSeal.rotation.x = -Math.PI / 2;
  throatSeal.position.y = 0.42;
  throatSeal.userData.decoratable = false;
  group.add(throatSeal);

  // Foot ring (glaze body + bisque contact edge)
  const footProfile = sampleProfile([
    [0.32, -0.87],
    [0.355, -0.85],
    [0.355, -0.80],
    [0.33, -0.78],
  ], 16);
  const footMesh = new THREE.Mesh(buildLatheGeometry(footProfile, 72, false), glazeMat);
  footMesh.userData.decoratable = false;
  group.add(footMesh);

  const bisqueMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.78 });
  const footRingBottom = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.016, 12, 64), bisqueMat);
  footRingBottom.rotation.x = Math.PI / 2;
  footRingBottom.position.y = -0.87;
  footRingBottom.userData.decoratable = false;
  group.add(footRingBottom);

  const bottomCap = new THREE.Mesh(new THREE.CircleGeometry(0.32, 48), glazeMat);
  bottomCap.rotation.x = Math.PI / 2;
  bottomCap.position.y = -0.85;
  bottomCap.userData.decoratable = false;
  group.add(bottomCap);

  return {
    group,
    parts: [bodyPart],
    decorMeshes: [bodyMesh],
    onBaseColorChange(colorKey) {
      const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;
      for (const item of baseColorSync) {
        item.mat.color.set(cfg.porcelainHex);
      }
    },
  };
}

/* ============================================================
 * 2. BOWL (敞口宫碗)
 * ============================================================ */
function createBowlModel() {
  const group = new THREE.Group();
  const glazeMat = makeAccentPorcelainMaterial('white');

  // Outer curved wall matching photo 2
  const outerProfile = sampleProfile([
    [0.41, -0.34],
    [0.64, -0.26],
    [0.81, -0.08],
    [0.89, 0.14],
    [0.94, 0.31],
    [0.985, 0.42],
  ], 64);

  const outerPart = new SurfacePart({
    partId: 'outer',
    label: '碗外壁',
    width: 2048,
    height: 1024,
    materialType: 'porcelain',
    wrapU: true,
    radiusAtV: outerProfile.radiusAtV,
    meridianLength: outerProfile.totalLength,
    baseScaleFactor: 0.34,
  });

  const outerMesh = new THREE.Mesh(
    buildLatheGeometry(outerProfile, 96, false),
    makeSurfaceMaterial('porcelain', outerPart.texture)
  );
  outerMesh.userData.decoratable = true;
  outerMesh.userData.part = outerPart;
  group.add(outerMesh);

  // Inner bowl basin (polar projection from above so center fish / medallion renders crisp)
  const innerProfile = sampleProfile([
    [0.0, -0.27],
    [0.28, -0.25],
    [0.56, -0.15],
    [0.77, 0.05],
    [0.89, 0.26],
    [0.945, 0.42],
  ], 56);

  const innerPart = new SurfacePart({
    partId: 'inner',
    label: '碗内壁',
    width: 1024,
    height: 1024,
    materialType: 'porcelain',
    wrapU: false,
    baseScaleFactor: 0.28,
  });

  const innerMesh = new THREE.Mesh(
    buildPolarDishGeometry(innerProfile, 96, { flipDown: false, uvRadius: 0.945 }),
    makeSurfaceMaterial('porcelain', innerPart.texture)
  );
  innerMesh.userData.decoratable = true;
  innerMesh.userData.part = innerPart;
  group.add(innerMesh);

  // Rounded porcelain lip rim bridging outer (0.985) and inner (0.945)
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.965, 0.022, 16, 96), glazeMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.42;
  rimRing.userData.decoratable = false;
  group.add(rimRing);

  // Foot ring
  const footProfile = sampleProfile([
    [0.39, -0.43],
    [0.42, -0.41],
    [0.42, -0.35],
    [0.41, -0.34],
  ], 14);
  const footMesh = new THREE.Mesh(buildLatheGeometry(footProfile, 72, false), glazeMat);
  footMesh.userData.decoratable = false;
  group.add(footMesh);

  const bisqueMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.78 });
  const footBottom = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.015, 12, 64), bisqueMat);
  footBottom.rotation.x = Math.PI / 2;
  footBottom.position.y = -0.43;
  footBottom.userData.decoratable = false;
  group.add(footBottom);

  const baseCap = new THREE.Mesh(new THREE.CircleGeometry(0.40, 48), glazeMat);
  baseCap.rotation.x = Math.PI / 2;
  baseCap.position.y = -0.39;
  baseCap.userData.decoratable = false;
  group.add(baseCap);

  return {
    group,
    parts: [outerPart, innerPart],
    decorMeshes: [outerMesh, innerMesh],
    onBaseColorChange(colorKey) {
      const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;
      glazeMat.color.set(cfg.porcelainHex);
    },
  };
}

/* ============================================================
 * 3. PLATE (青花圆盘)
 * ============================================================ */
function createPlateModel() {
  const group = new THREE.Group();
  const glazeMat = makeAccentPorcelainMaterial('white');
  const R = 1.05;

  const frontProfile = sampleProfile([
    [0.0, 0.0],
    [0.46, 0.008],
    [0.68, 0.035],
    [0.88, 0.105],
    [1.03, 0.175],
  ], 48);

  const frontPart = new SurfacePart({
    partId: 'front',
    label: '盘心正面',
    width: 1024,
    height: 1024,
    materialType: 'porcelain',
    wrapU: false,
    baseScaleFactor: 0.28,
  });

  const frontMesh = new THREE.Mesh(
    buildPolarDishGeometry(frontProfile, 96, { flipDown: false, uvRadius: R }),
    makeSurfaceMaterial('porcelain', frontPart.texture)
  );
  frontMesh.userData.decoratable = true;
  frontMesh.userData.part = frontPart;
  group.add(frontMesh);

  const backProfile = sampleProfile([
    [0.0, -0.045],
    [0.48, -0.04],
    [0.68, -0.005],
    [0.88, 0.068],
    [1.03, 0.145],
  ], 48);

  const backPart = new SurfacePart({
    partId: 'back',
    label: '盘背底部',
    width: 1024,
    height: 1024,
    materialType: 'porcelain',
    wrapU: false,
    baseScaleFactor: 0.28,
  });

  const backMesh = new THREE.Mesh(
    buildPolarDishGeometry(backProfile, 96, { flipDown: true, uvRadius: R }),
    makeSurfaceMaterial('porcelain', backPart.texture)
  );
  backMesh.userData.decoratable = true;
  backMesh.userData.part = backPart;
  group.add(backMesh);

  // Rounded porcelain rim
  const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.018, 16, 96), glazeMat);
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.y = 0.16;
  rimTorus.userData.decoratable = false;
  group.add(rimTorus);

  // Foot ring on underside
  const footProfile = sampleProfile([
    [0.54, -0.085],
    [0.575, -0.075],
    [0.575, -0.02],
  ], 10);
  const footMesh = new THREE.Mesh(buildLatheGeometry(footProfile, 72, false), glazeMat);
  footMesh.userData.decoratable = false;
  group.add(footMesh);

  const bisqueMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.78 });
  const footBottom = new THREE.Mesh(new THREE.TorusGeometry(0.558, 0.012, 10, 64), bisqueMat);
  footBottom.rotation.x = Math.PI / 2;
  footBottom.position.y = -0.085;
  footBottom.userData.decoratable = false;
  group.add(footBottom);

  return {
    group,
    parts: [frontPart, backPart],
    decorMeshes: [frontMesh, backMesh],
    onBaseColorChange(colorKey) {
      const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;
      glazeMat.color.set(cfg.porcelainHex);
    },
  };
}

/* ============================================================
 * 4. ROUND FAN (竹柄流苏团扇)
 * ============================================================ */
function buildFanFaceGeometry(radius, centerY, zOffset, isBack) {
  const rings = 28;
  const segs = 96;
  const cols = segs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ir = 0; ir <= rings; ir += 1) {
    const frac = ir / rings;
    const r = radius * frac;
    const puff = 0.005 + 0.009 * Math.cos(frac * Math.PI * 0.5);
    const z = (isBack ? -1 : 1) * (Math.abs(zOffset) + puff);

    for (let it = 0; it < cols; it += 1) {
      const theta = (it / segs) * Math.PI * 2;
      const x = r * Math.cos(theta);
      const y = centerY + r * Math.sin(theta);
      positions.push(x, y, z);

      const u = isBack
        ? 0.5 - 0.49 * (x / radius)
        : 0.5 + 0.49 * (x / radius);
      const v = 0.5 + 0.49 * ((y - centerY) / radius);
      uvs.push(u, v);
    }
  }

  for (let ir = 0; ir < rings; ir += 1) {
    for (let it = 0; it < segs; it += 1) {
      const a = ir * cols + it;
      const b = (ir + 1) * cols + it;
      const c = (ir + 1) * cols + (it + 1);
      const d = ir * cols + (it + 1);
      if (isBack) {
        indices.push(a, c, b);
        if (ir > 0) indices.push(a, d, c);
      } else {
        indices.push(a, b, c);
        if (ir > 0) indices.push(a, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createFanModel() {
  const group = new THREE.Group();
  const radius = 0.78;
  const centerY = 0.24;

  const frontPart = new SurfacePart({
    partId: 'front',
    label: '扇面正面',
    width: 1024,
    height: 1024,
    materialType: 'silk',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const backPart = new SurfacePart({
    partId: 'back',
    label: '扇面背面',
    width: 1024,
    height: 1024,
    materialType: 'silk',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const frontMesh = new THREE.Mesh(
    buildFanFaceGeometry(radius, centerY, 0.002, false),
    makeSurfaceMaterial('silk', frontPart.texture)
  );
  frontMesh.userData.decoratable = true;
  frontMesh.userData.part = frontPart;
  group.add(frontMesh);

  const backMesh = new THREE.Mesh(
    buildFanFaceGeometry(radius, centerY, 0.002, true),
    makeSurfaceMaterial('silk', backPart.texture)
  );
  backMesh.userData.decoratable = true;
  backMesh.userData.part = backPart;
  group.add(backMesh);

  // Bamboo rim hoop
  const bambooMat = new THREE.MeshPhysicalMaterial({
    color: 0xcda465,
    roughness: 0.44,
    clearcoat: 0.22,
  });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.006, 0.020, 18, 108), bambooMat);
  hoop.position.y = centerY;
  hoop.userData.decoratable = false;
  group.add(hoop);

  // Subtle bamboo binding notches around the rim (matching photo 1)
  const notchMat = new THREE.MeshStandardMaterial({ color: 0xa67a3f, roughness: 0.6 });
  for (let i = 0; i < 24; i += 1) {
    const ang = (i / 24) * Math.PI * 2;
    const notch = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.003, 6, 14), notchMat);
    notch.position.set(
      (radius + 0.006) * Math.cos(ang),
      centerY + (radius + 0.006) * Math.sin(ang),
      0
    );
    notch.rotation.z = ang;
    notch.rotation.x = Math.PI / 2;
    notch.userData.decoratable = false;
    group.add(notch);
  }

  // Carved wood handle & shield clasp (matching photo 1)
  const woodMat = new THREE.MeshPhysicalMaterial({
    color: 0xb77833,
    roughness: 0.36,
    clearcoat: 0.3,
  });

  // Tapered wooden handle
  const handlePts = [
    new THREE.Vector2(0.0, -1.24),
    new THREE.Vector2(0.042, -1.22),
    new THREE.Vector2(0.056, -1.16),
    new THREE.Vector2(0.045, -1.09),
    new THREE.Vector2(0.042, -0.78),
    new THREE.Vector2(0.036, -0.56),
    new THREE.Vector2(0.0, -0.55),
  ];
  const handleMesh = new THREE.Mesh(new THREE.LatheGeometry(handlePts, 28), woodMat);
  handleMesh.userData.decoratable = false;
  group.add(handleMesh);

  // Shield clasp gripping bottom of fan frame
  const claspShape = new THREE.Shape();
  claspShape.moveTo(-0.058, -0.58);
  claspShape.lineTo(0.058, -0.58);
  claspShape.quadraticCurveTo(0.068, -0.47, 0.0, -0.45);
  claspShape.quadraticCurveTo(-0.068, -0.47, -0.058, -0.58);
  const claspGeom = new THREE.ExtrudeGeometry(claspShape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
  });
  claspGeom.translate(0, 0, -0.028);
  const claspMesh = new THREE.Mesh(claspGeom, woodMat);
  claspMesh.userData.decoratable = false;
  group.add(claspMesh);

  // Small brass pin at clasp and handle base
  const pinMat = new THREE.MeshStandardMaterial({ color: 0x7c5a2b, metalness: 0.7, roughness: 0.35 });
  const pinTop = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.082, 16), pinMat);
  pinTop.rotation.x = Math.PI / 2;
  pinTop.position.set(0, -0.505, 0);
  pinTop.userData.decoratable = false;
  group.add(pinTop);

  // Hanging cord + white jade bead + ice-blue silk tassel
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -1.23, 0),
    new THREE.Vector3(0.012, -1.30, 0.006),
    new THREE.Vector3(0.025, -1.37, 0.01),
  ]);
  const cordMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cordCurve, 12, 0.0065, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x5c2b24, roughness: 0.7 })
  );
  cordMesh.userData.decoratable = false;
  group.add(cordMesh);

  const beadMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 24, 18),
    new THREE.MeshPhysicalMaterial({ color: 0xf7f8f3, roughness: 0.14, clearcoat: 0.85 })
  );
  beadMesh.position.set(0.025, -1.385, 0.01);
  beadMesh.userData.decoratable = false;
  group.add(beadMesh);

  const tasselMat = new THREE.MeshPhysicalMaterial({
    color: 0x90bee3,
    roughness: 0.58,
    sheen: 0.5,
    sheenRoughness: 0.4,
  });
  const tasselCap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 14), tasselMat);
  tasselCap.position.set(0.025, -1.43, 0.01);
  tasselCap.userData.decoratable = false;
  group.add(tasselCap);

  const tasselBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.048, 0.24, 24, 1, false), tasselMat);
  tasselBody.position.set(0.025, -1.55, 0.01);
  tasselBody.userData.decoratable = false;
  group.add(tasselBody);

  return {
    group,
    parts: [frontPart, backPart],
    decorMeshes: [frontMesh, backMesh],
    onBaseColorChange() {
      // Bamboo frame, wood handle & blue silk tassel stay authentic regardless of silk face base color
    },
  };
}

/* ============================================================
 * 5. PILLOW (方形饱满抱枕)
 * ============================================================ */
function pillowPoint(nx, ny, isBack) {
  // Subtle natural cushion corner flare matching photo 5
  const x = nx * 0.78 * (1 - 0.048 * (1 - ny * ny));
  const y = ny * 0.78 * (1 - 0.048 * (1 - nx * nx));
  const loft = 0.275 * Math.pow(
    Math.max(0, Math.cos(nx * Math.PI * 0.5) * Math.cos(ny * Math.PI * 0.5)),
    0.66
  );
  const z = isBack ? -loft : loft;
  return [x, y, z];
}

function buildPillowHalfGeometry(isBack) {
  const segs = 48;
  const cols = segs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segs; iy += 1) {
    const v = iy / segs;
    const ny = -1 + 2 * v;
    for (let ix = 0; ix <= segs; ix += 1) {
      const u = ix / segs;
      const nx = isBack ? 1 - 2 * u : -1 + 2 * u;
      const [x, y, z] = pillowPoint(nx, ny, isBack);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segs; iy += 1) {
    for (let ix = 0; ix < segs; ix += 1) {
      const a = iy * cols + ix;
      const b = iy * cols + (ix + 1);
      const c = (iy + 1) * cols + (ix + 1);
      const d = (iy + 1) * cols + ix;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createPillowModel() {
  const group = new THREE.Group();
  const fabricMat = makeAccentFabricMaterial('white');

  const frontPart = new SurfacePart({
    partId: 'front',
    label: '抱枕正面',
    width: 1024,
    height: 1024,
    materialType: 'fabric',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const backPart = new SurfacePart({
    partId: 'back',
    label: '抱枕背面',
    width: 1024,
    height: 1024,
    materialType: 'fabric',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const frontMesh = new THREE.Mesh(
    buildPillowHalfGeometry(false),
    makeSurfaceMaterial('fabric', frontPart.texture)
  );
  frontMesh.userData.decoratable = true;
  frontMesh.userData.part = frontPart;
  group.add(frontMesh);

  const backMesh = new THREE.Mesh(
    buildPillowHalfGeometry(true),
    makeSurfaceMaterial('fabric', backPart.texture)
  );
  backMesh.userData.decoratable = true;
  backMesh.userData.part = backPart;
  group.add(backMesh);

  // Fabric perimeter piping seam
  const edgePts = [];
  const step = 18;
  for (let i = 0; i < step; i += 1) edgePts.push(pillowPoint(-1 + (2 * i) / step, -1, false));
  for (let i = 0; i < step; i += 1) edgePts.push(pillowPoint(1, -1 + (2 * i) / step, false));
  for (let i = 0; i < step; i += 1) edgePts.push(pillowPoint(1 - (2 * i) / step, 1, false));
  for (let i = 0; i < step; i += 1) edgePts.push(pillowPoint(-1, 1 - (2 * i) / step, false));
  const pipingCurve = new THREE.CatmullRomCurve3(
    edgePts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true
  );
  const pipingMesh = new THREE.Mesh(new THREE.TubeGeometry(pipingCurve, 120, 0.017, 10, true), fabricMat);
  pipingMesh.userData.decoratable = false;
  group.add(pipingMesh);

  return {
    group,
    parts: [frontPart, backPart],
    decorMeshes: [frontMesh, backMesh],
    onBaseColorChange(colorKey) {
      const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;
      fabricMat.color.set(cfg.fabricHex);
    },
  };
}

/* ============================================================
 * 6. WOODEN-BEAD HANDLE CANVAS BAG (木珠提手帆布包)
 * ============================================================ */
function bagSurfacePoint(nx, ny, isBack) {
  // Slight trapezoid taper & soft belly curve matching photo 6
  const vNorm = (ny + 1) * 0.5; // 0 bottom -> 1 top
  const halfW = 0.59 - 0.045 * vNorm + 0.015 * Math.sin(vNorm * Math.PI);
  const x = nx * halfW;
  // Soft top mouth smile curve
  const topDip = vNorm > 0.75 ? -0.024 * Math.cos(nx * Math.PI * 0.5) * ((vNorm - 0.75) / 0.25) : 0;
  const y = -0.72 + vNorm * 0.94 + topDip;
  const edgeFade = Math.sqrt(Math.max(0.06, 1 - Math.pow(Math.abs(nx), 4.2)));
  const depthProfile = 0.165 * (1 - 0.58 * vNorm) + 0.045 * Math.sin(vNorm * Math.PI);
  const z = (isBack ? -1 : 1) * depthProfile * edgeFade;
  return [x, y, z];
}

function buildBagPanelGeometry(isBack) {
  const segX = 40;
  const segY = 36;
  const cols = segX + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segY; iy += 1) {
    const v = iy / segY;
    const ny = -1 + 2 * v;
    for (let ix = 0; ix <= segX; ix += 1) {
      const u = ix / segX;
      const nx = isBack ? 1 - 2 * u : -1 + 2 * u;
      const [x, y, z] = bagSurfacePoint(nx, ny, isBack);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segY; iy += 1) {
    for (let ix = 0; ix < segX; ix += 1) {
      const a = iy * cols + ix;
      const b = iy * cols + (ix + 1);
      const c = (iy + 1) * cols + (ix + 1);
      const d = (iy + 1) * cols + ix;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildBagGussetGeometry() {
  // Bridges the left, bottom, and right perimeter edges smoothly between front & back panels
  const borderSteps = [];
  const s = 22;
  // Left edge top -> bottom
  for (let i = 0; i <= s; i += 1) borderSteps.push([-1, 1 - (2 * i) / s]);
  // Bottom edge left -> right
  for (let i = 1; i <= s; i += 1) borderSteps.push([-1 + (2 * i) / s, -1]);
  // Right edge bottom -> top
  for (let i = 1; i <= s; i += 1) borderSteps.push([1, -1 + (2 * i) / s]);

  const zSlices = 10;
  const cols = zSlices + 1;
  const positions = [];
  const indices = [];

  for (let ip = 0; ip < borderSteps.length; ip += 1) {
    const [nx, ny] = borderSteps[ip];
    const pf = bagSurfacePoint(nx, ny, false);
    const pb = bagSurfacePoint(nx, ny, true);
    for (let iz = 0; iz <= zSlices; iz += 1) {
      const t = iz / zSlices;
      const z = pf[2] * (1 - t) + pb[2] * t;
      const bulge = Math.sin(t * Math.PI) * 0.025;
      const x = pf[0] + Math.sign(nx) * (ny > -0.95 ? bulge * 0.6 : 0);
      const y = pf[1] - (ny <= -0.95 ? bulge * 0.5 : 0);
      positions.push(x, y, z);
    }
  }

  for (let ip = 0; ip < borderSteps.length - 1; ip += 1) {
    for (let iz = 0; iz < zSlices; iz += 1) {
      const a = ip * cols + iz;
      const b = (ip + 1) * cols + iz;
      const c = (ip + 1) * cols + (iz + 1);
      const d = ip * cols + (iz + 1);
      indices.push(a, c, b, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createBagModel() {
  const group = new THREE.Group();
  const fabricMat = makeAccentFabricMaterial('white');

  const frontPart = new SurfacePart({
    partId: 'front',
    label: '包身正面',
    width: 1024,
    height: 1024,
    materialType: 'fabric',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const backPart = new SurfacePart({
    partId: 'back',
    label: '包身背面',
    width: 1024,
    height: 1024,
    materialType: 'fabric',
    wrapU: false,
    baseScaleFactor: 0.30,
  });

  const frontMesh = new THREE.Mesh(
    buildBagPanelGeometry(false),
    makeSurfaceMaterial('fabric', frontPart.texture)
  );
  frontMesh.userData.decoratable = true;
  frontMesh.userData.part = frontPart;
  group.add(frontMesh);

  const backMesh = new THREE.Mesh(
    buildBagPanelGeometry(true),
    makeSurfaceMaterial('fabric', backPart.texture)
  );
  backMesh.userData.decoratable = true;
  backMesh.userData.part = backPart;
  group.add(backMesh);

  // Side & bottom gusset bridging front and back
  const gussetMesh = new THREE.Mesh(buildBagGussetGeometry(), fabricMat);
  gussetMesh.userData.decoratable = false;
  group.add(gussetMesh);

  // Bag top interior shadow strip
  const liningMat = new THREE.MeshStandardMaterial({ color: 0xd6d1c6, roughness: 0.9 });
  const liningMesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.14), liningMat);
  liningMesh.position.set(0, 0.175, 0);
  liningMesh.userData.decoratable = false;
  group.add(liningMesh);

  // Top center fold-over clasp tongue + antique bronze snap button (matching photo 6)
  const tongueCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.13, -0.075),
    new THREE.Vector3(0, 0.225, -0.04),
    new THREE.Vector3(0, 0.24, 0.015),
    new THREE.Vector3(0, 0.16, 0.078),
    new THREE.Vector3(0, 0.01, 0.095),
  ]);
  const tongueGeom = new THREE.TubeGeometry(tongueCurve, 24, 0.078, 12, false);
  tongueGeom.scale(1.0, 1.0, 0.26);
  const tongueMesh = new THREE.Mesh(tongueGeom, fabricMat);
  tongueMesh.userData.decoratable = false;
  group.add(tongueMesh);

  // Rounded tip cap for clasp tongue
  const tipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.032, 24), fabricMat);
  tipCap.rotation.x = Math.PI / 2;
  tipCap.position.set(0, 0.008, 0.088);
  tipCap.userData.decoratable = false;
  group.add(tipCap);

  // Antique brass snap button
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x826736,
    metalness: 0.82,
    roughness: 0.3,
  });
  const snapButton = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.044, 0.018, 28), brassMat);
  snapButton.rotation.x = Math.PI / 2;
  snapButton.position.set(0, 0.015, 0.106);
  snapButton.userData.decoratable = false;
  group.add(snapButton);

  // Pale wooden connector rings & canvas ear loops on left/right corners
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0xe6cda6, roughness: 0.55, clearcoat: 0.12 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.03), fabricMat);
    ear.position.set(side * 0.48, 0.22, 0);
    ear.userData.decoratable = false;
    group.add(ear);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.013, 14, 32), ringMat);
    ring.position.set(side * 0.48, 0.28, 0);
    ring.userData.decoratable = false;
    group.add(ring);
  }

  // Alternating walnut & maple wooden bead arch handle (matching photo 6)
  const walnutMat = new THREE.MeshPhysicalMaterial({ color: 0x743c1e, roughness: 0.34, clearcoat: 0.28 });
  const mapleMat = new THREE.MeshPhysicalMaterial({ color: 0xd9ad77, roughness: 0.38, clearcoat: 0.22 });
  const spacerMat = new THREE.MeshPhysicalMaterial({ color: 0xe3c79b, roughness: 0.44, clearcoat: 0.15 });

  // Curated symmetric bead sequence from left ring (t=0.05) across apex (t=0.5) to right ring (t=0.95)
  const beadSpec = [
    { r: 0.025, mat: spacerMat },
    { r: 0.068, mat: walnutMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.070, mat: mapleMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.072, mat: walnutMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.062, mat: mapleMat },
    { r: 0.022, mat: spacerMat },
    { r: 0.052, mat: walnutMat },
    { r: 0.020, mat: spacerMat },
    { r: 0.048, mat: walnutMat },
    { r: 0.019, mat: spacerMat },
    { r: 0.058, mat: walnutMat }, // Top center focal walnut bead
    { r: 0.019, mat: spacerMat },
    { r: 0.048, mat: walnutMat },
    { r: 0.020, mat: spacerMat },
    { r: 0.052, mat: walnutMat },
    { r: 0.022, mat: spacerMat },
    { r: 0.062, mat: mapleMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.072, mat: walnutMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.070, mat: mapleMat },
    { r: 0.024, mat: spacerMat },
    { r: 0.068, mat: walnutMat },
    { r: 0.025, mat: spacerMat },
  ];

  // Sample dense arch curve and place beads by exact diameter packing
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, 0.31, 0),
    new THREE.Vector3(-0.45, 0.65, 0),
    new THREE.Vector3(-0.27, 0.96, 0),
    new THREE.Vector3(0, 1.07, 0),
    new THREE.Vector3(0.27, 0.96, 0),
    new THREE.Vector3(0.45, 0.65, 0),
    new THREE.Vector3(0.48, 0.31, 0),
  ]);
  const totalCurveLen = archCurve.getLength();
  const totalBeadSpan = beadSpec.reduce((acc, b) => acc + b.r * 2, 0);
  const scaleSpan = totalCurveLen / totalBeadSpan;

  let cursor = 0;
  for (const b of beadSpec) {
    const r = b.r * scaleSpan * 0.96;
    cursor += b.r * scaleSpan;
    const u = Math.min(0.995, Math.max(0.005, cursor / totalCurveLen));
    const pt = archCurve.getPointAt(u);
    const tangent = archCurve.getTangentAt(u);

    const beadMesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), b.mat);
    beadMesh.position.copy(pt);
    // Slightly flatten along curve tangent like authentic lathe-turned wood beads
    beadMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    beadMesh.scale.set(1, 0.92, 1);
    beadMesh.userData.decoratable = false;
    group.add(beadMesh);

    cursor += b.r * scaleSpan;
  }

  // Hidden cord passing through beads
  const innerCord = new THREE.Mesh(
    new THREE.TubeGeometry(archCurve, 48, 0.011, 8, false),
    new THREE.MeshStandardMaterial({ color: 0xc2a880, roughness: 0.8 })
  );
  innerCord.userData.decoratable = false;
  group.add(innerCord);

  return {
    group,
    parts: [frontPart, backPart],
    decorMeshes: [frontMesh, backMesh],
    onBaseColorChange(colorKey) {
      const cfg = BASE_COLORS[colorKey] || BASE_COLORS.white;
      fabricMat.color.set(cfg.fabricHex);
      liningMat.color.set(colorKey === 'blue' ? '#13315c' : '#d6d1c6');
    },
  };
}

export function createObjectInstance(objectId) {
  switch (objectId) {
    case 'vase':
      return createVaseModel();
    case 'bowl':
      return createBowlModel();
    case 'plate':
      return createPlateModel();
    case 'fan':
      return createFanModel();
    case 'pillow':
      return createPillowModel();
    case 'bag':
      return createBagModel();
    default:
      return createVaseModel();
  }
}

/**
 * Generates crisp inline SVG icon markup for the left object-selector panel.
 */
export function getObjectIconSvg(objectId) {
  const icons = {
    vase: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M23 11h18c-3 4-4 9-4 15 0 7 9 13 9 21 0 6-5 10-14 10s-14-4-14-10c0-8 9-14 9-21 0-6-1-11-4-15z" fill="#f7f9fc"/>
      <path d="M24 57h16v3H24z" fill="#e8eef7"/>
      <ellipse cx="32" cy="11" rx="9" ry="2.2" fill="#e8eef7"/>
      <circle cx="32" cy="43" r="4.5" stroke-width="1.5" opacity=".6"/>
    </svg>`,
    bowl: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 25c0 16 9 25 22 25s22-9 22-25H10z" fill="#f7f9fc"/>
      <ellipse cx="32" cy="25" rx="22" ry="5" fill="#e8eef7"/>
      <path d="M23 50h18v4H23z" fill="#e8eef7"/>
      <path d="M20 35c6 3 18 3 24 0" stroke-width="1.5" opacity=".55"/>
    </svg>`,
    plate: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2">
      <circle cx="32" cy="32" r="23" fill="#f7f9fc"/>
      <circle cx="32" cy="32" r="15" stroke-width="1.6" stroke-dasharray="3 2.5" opacity=".65"/>
      <circle cx="32" cy="32" r="5" stroke-width="1.6" opacity=".55"/>
    </svg>`,
    fan: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
      <circle cx="32" cy="26" r="18" fill="#f7f9fc"/>
      <path d="M32 44v11" stroke-width="3.2"/>
      <path d="M32 55c2 2 4 3 4 5" stroke-width="1.5"/>
      <circle cx="36" cy="60" r="1.8" fill="currentColor"/>
    </svg>`,
    pillow: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
      <path d="M13 14c12 3 26 3 38 0-3 12-3 24 0 36-12-3-26-3-38 0 3-12 3-24 0-36z" fill="#f7f9fc"/>
      <path d="M26 26l6-4 6 4-2 7h-8z" stroke-width="1.5" opacity=".6"/>
    </svg>`,
    bag: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M20 30c0-11 5-19 12-19s12 8 12 19" stroke-dasharray="1 4.2" stroke-width="3.5"/>
      <path d="M15 30h34l2 25H13l2-25z" fill="#f7f9fc"/>
      <path d="M29 30v9a3 3 0 006 0v-9" fill="#e8eef7"/>
      <circle cx="32" cy="38" r="1.6" fill="currentColor"/>
    </svg>`,
  };
  return icons[objectId] || icons.vase;
}
