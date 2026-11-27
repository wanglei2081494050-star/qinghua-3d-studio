import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'raw_patterns');
const OUT_PAT_DIR = path.join(ROOT, 'assets', 'patterns');
const VENDOR_DIR = path.join(ROOT, 'vendor');
const NM_DIR = path.join(ROOT, 'node_modules');

const PATTERN_MANIFEST = [
  { raw: '103e34b6f9b0c370de86d8fe5f3066fe.jpg', id: 'pat_01', name: '回纹边饰', category: 'border', categoryLabel: '边饰', isBorderStrip: true },
  { raw: '50194a8ac4f30c05d98cbe4ff889a84f.jpg', id: 'pat_02', name: '如意云头纹', category: 'border', categoryLabel: '边饰', isBorderStrip: true },
  { raw: '809c1593c8f6a97c3355009df96b126d.jpg', id: 'pat_03', name: '卷云纹带', category: 'border', categoryLabel: '边饰', isBorderStrip: true },
  { raw: 'e94caeb17ece9f8332cbfd5be7ec9f2c.jpg', id: 'pat_04', name: '海水波浪纹', category: 'border', categoryLabel: '边饰', isBorderStrip: true },
  { raw: 'f0f56431c4a2d7085ba3c66993912a55.jpg', id: 'pat_05', name: '莲瓣灵芝纹', category: 'border', categoryLabel: '边饰', isBorderStrip: true },
  { raw: '1c24235e8a79b6765af2db8dc9ce9996.jpg', id: 'pat_06', name: '八瓣宝相花', category: 'flower', categoryLabel: '团花', isBorderStrip: false },
  { raw: '800898bdafc7ef52afe4c5cf9e979366.jpg', id: 'pat_07', name: '缠枝团莲纹', category: 'flower', categoryLabel: '团花', isBorderStrip: false },
  { raw: 'ef75f44a8f4db28c1e63e27f7278d0d6.jpg', id: 'pat_08', name: '重瓣宝相莲', category: 'flower', categoryLabel: '团花', isBorderStrip: false },
  { raw: '6de2bdc80587db6f3d27c6ce32d0fc4c.jpg', id: 'pat_09', name: '青花盛莲', category: 'flower', categoryLabel: '团花', isBorderStrip: false },
  { raw: '21293cfdcdd39582ae4b7692d4a25cca.jpg', id: 'pat_10', name: '戏水游鲤一', category: 'fish', categoryLabel: '鱼藻', isBorderStrip: false },
  { raw: '734ecdb2cfa29fcb34cfa53fb7ef5a05.jpg', id: 'pat_11', name: '戏水游鲤二', category: 'fish', categoryLabel: '鱼藻', isBorderStrip: false },
  { raw: '9748bed23dac23880668f7ca35242e79.jpg', id: 'pat_12', name: '青花跃鲤', category: 'fish', categoryLabel: '鱼藻', isBorderStrip: false },
  { raw: 'c51730b36f1ad866392340ee7ed33184.png', id: 'pat_13', name: '水墨青鲫', category: 'fish', categoryLabel: '鱼藻', isBorderStrip: false },
  { raw: '16877ed42dcd1297ace218f7b3e1d596.jpg', id: 'pat_14', name: '兰草涟漪', category: 'plant', categoryLabel: '鱼藻', isBorderStrip: false },
  { raw: '8260149ffe51d07ef1267d5c66a6b16c.jpg', id: 'pat_15', name: '柔波水草', category: 'plant', categoryLabel: '鱼藻', isBorderStrip: false, crop: { left: 0, top: 664, width: 1280, height: 1279 } },
  { raw: 'ad86d78589709e90239aa3d059d61fa5.jpg', id: 'pat_16', name: '翠藻水泡', category: 'plant', categoryLabel: '鱼藻', isBorderStrip: false },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

async function copyVendors() {
  await fs.mkdir(VENDOR_DIR, { recursive: true });

  await fs.copyFile(
    path.join(NM_DIR, 'three', 'build', 'three.module.js'),
    path.join(VENDOR_DIR, 'three.module.js')
  );
  await fs.copyFile(
    path.join(NM_DIR, 'three', 'build', 'three.core.js'),
    path.join(VENDOR_DIR, 'three.core.js')
  );

  let orbitSrc = await fs.readFile(
    path.join(NM_DIR, 'three', 'examples', 'jsm', 'controls', 'OrbitControls.js'),
    'utf8'
  );
  orbitSrc = orbitSrc.replace(/from\s+['"](?:three|\.\.\/\.\.\/build\/three\.module\.js)['"]\s*;/g, "from './three.module.js';");
  await fs.writeFile(path.join(VENDOR_DIR, 'OrbitControls.js'), orbitSrc, 'utf8');

  await fs.copyFile(
    path.join(NM_DIR, 'mqtt', 'dist', 'mqtt.min.js'),
    path.join(VENDOR_DIR, 'mqtt.min.js')
  );

  const qrCore = await fs.readFile(path.join(NM_DIR, 'qrcode-generator', 'dist', 'qrcode.js'), 'utf8');
  const qrUtf8 = await fs.readFile(path.join(NM_DIR, 'qrcode-generator', 'dist', 'qrcode_UTF8.js'), 'utf8');
  await fs.writeFile(path.join(VENDOR_DIR, 'qrcode.min.js'), `${qrCore}\n${qrUtf8}\n`, 'utf8');
  console.log('Copied local vendor libraries into vendor/.');
}

async function processPattern(entry) {
  const inputPath = path.join(RAW_DIR, entry.raw);
  let pipeline = sharp(inputPath);
  if (entry.crop) {
    pipeline = pipeline.extract(entry.crop);
  }
  const { data, info } = await pipeline
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;
  const out = Buffer.alloc(W * H * 4);

  const wmX = Math.floor(W * 0.74);
  const wmY = Math.floor(H * 0.90);

  let minX = W;
  let minY = H;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      // Remove bottom-right "豆包 AI 生成" watermark
      if (x >= wmX && y >= wmY) {
        r = 255; g = 255; b = 255;
      }
      // Clean outer 4px artifacts on isolated motifs
      if (!entry.isBorderStrip && (x < 4 || x >= W - 4 || y < 4 || y >= H - 4)) {
        r = 255; g = 255; b = 255;
      }

      if (r > 243 && g > 243 && b > 243) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        continue;
      }

      const rawA = Math.min(1, Math.max(0, (245 - Math.min(r, g)) / 225));
      if (rawA < 0.035) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        continue;
      }

      const outR = clamp(Math.round((r - 255 * (1 - rawA)) / rawA), 0, 255);
      const outG = clamp(Math.round((g - 255 * (1 - rawA)) / rawA), 0, 255);
      const outB = clamp(Math.round((b - 255 * (1 - rawA)) / rawA), 0, 255);
      const outA = clamp(Math.round(rawA * 255), 0, 255);

      out[idx] = outR;
      out[idx + 1] = outG;
      out[idx + 2] = outB;
      out[idx + 3] = outA;

      if (outA > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let img = sharp(out, { raw: { width: W, height: H, channels: 4 } });

  if (maxX >= minX && maxY >= minY) {
    if (entry.isBorderStrip) {
      // Trim only top & bottom, keep full left-to-right width for seamless 360 wrapping
      const top = clamp(minY - 8, 0, H - 1);
      const bottom = clamp(maxY + 8, top + 1, H - 1);
      img = img.extract({
        left: 0,
        top,
        width: W,
        height: bottom - top + 1,
      });
      img = img.resize({ width: 1024, withoutEnlargement: false });
    } else {
      const left = clamp(minX - 14, 0, W - 1);
      const top = clamp(minY - 14, 0, H - 1);
      const right = clamp(maxX + 14, left + 1, W - 1);
      const bottom = clamp(maxY + 14, top + 1, H - 1);
      img = img.extract({
        left,
        top,
        width: right - left + 1,
        height: bottom - top + 1,
      });
      img = img.resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: false });
    }
  }

  const outFileName = `${entry.id}.png`;
  const outPath = path.join(OUT_PAT_DIR, outFileName);
  const res = await img.png({ compressionLevel: 9 }).toFile(outPath);

  console.log(`Processed ${outFileName} (${entry.name}): ${res.width}x${res.height}`);
  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    categoryLabel: entry.categoryLabel,
    isBorderStrip: entry.isBorderStrip,
    src: `assets/patterns/${outFileName}`,
    width: res.width,
    height: res.height,
  };
}

async function main() {
  await fs.mkdir(OUT_PAT_DIR, { recursive: true });
  await copyVendors();

  const metadata = [];
  for (const entry of PATTERN_MANIFEST) {
    metadata.push(await processPattern(entry));
  }

  const dataModule = `// Auto-generated by scripts/build-assets.mjs
export const PATTERNS = ${JSON.stringify(metadata, null, 2)};

export const PATTERN_MAP = Object.fromEntries(PATTERNS.map((p) => [p.id, p]));
`;
  await fs.writeFile(path.join(ROOT, 'js', 'patterns-data.js'), dataModule, 'utf8');
  console.log('Generated js/patterns-data.js successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
