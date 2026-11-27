import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

async function copyRecursive(src, dest) {
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.mkdir(dest, { recursive: true });
    for (const entry of await fs.readdir(src)) {
      await copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(src, dest);
  }
}

async function main() {
  await fs.rm(PUBLIC_DIR, { recursive: true, force: true });
  await fs.mkdir(PUBLIC_DIR, { recursive: true });

  for (const file of ['index.html', 'teacher.html']) {
    await copyRecursive(path.join(ROOT, file), path.join(PUBLIC_DIR, file));
  }
  for (const dir of ['css', 'js', 'vendor', 'assets']) {
    await copyRecursive(path.join(ROOT, dir), path.join(PUBLIC_DIR, dir));
  }
  console.log('Built clean public/ directory for static publishing.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
