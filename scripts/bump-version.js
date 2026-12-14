'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const versionFile = path.join(root, 'VERSION');
const arg = String(process.argv[2] || '').trim().replace(/^v/i, '');
const raw = arg || (fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim().replace(/^v/i, '') : '');

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(raw)) {
  console.error('Usage: node scripts/bump-version.js [<X.Y.Z>]  (defaults to reading root VERSION)');
  process.exit(1);
}

fs.writeFileSync(versionFile, raw + '\n', 'utf8');

const pkgFile = path.join(root, 'hub', 'package.json');
const tauriFile = path.join(root, 'desktop', 'tauri.conf.json');
const cargoFile = path.join(root, 'desktop', 'Cargo.toml');

const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
pkg.version = raw;
fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

if (fs.existsSync(tauriFile)) {
  const tauri = JSON.parse(fs.readFileSync(tauriFile, 'utf8'));
  tauri.version = raw;
  fs.writeFileSync(tauriFile, JSON.stringify(tauri, null, 2) + '\n', 'utf8');
}

if (fs.existsSync(cargoFile)) {
  const cargo = fs.readFileSync(cargoFile, 'utf8');
  const next = cargo.replace(/^version\s*=\s*"[^"]*"/m, `version = "${raw}"`);
  fs.writeFileSync(cargoFile, next, 'utf8');
}

console.log(`Synced VERSION=${raw} -> hub/package.json, desktop/tauri.conf.json, desktop/Cargo.toml`);
console.log(`Next: git add -A && git commit -m "chore: release v${raw}" && git tag v${raw} && git push origin HEAD v${raw}`);
