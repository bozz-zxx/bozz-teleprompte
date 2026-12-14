import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(root, 'src', 'renderer');
const outRoot = path.join(root, 'dist', 'renderer-build', 'renderer');

/** @param {string} dir */
function copyStatic(dir) {
  for (const entry of readdirSync(dir)) {
    const src = path.join(dir, entry);
    const stat = statSync(src);
    if (stat.isDirectory()) {
      copyStatic(src);
      continue;
    }
    if (src.endsWith('.ts')) continue;
    const rel = path.relative(srcRoot, src);
    const dest = path.join(outRoot, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(src, dest);
  }
}

if (existsSync(srcRoot)) {
  copyStatic(srcRoot);
  console.log(`[copy-assets] static renderer files -> ${path.relative(root, outRoot)}`);
}
