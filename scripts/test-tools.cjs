'use strict';
const fs = require('node:fs');
const path = require('node:path');

function dirs(root, pattern) {
  try {
    return fs.readdirSync(root, {withFileTypes:true})
      .filter(entry => entry.isDirectory() && pattern.test(entry.name))
      .map(entry => entry.name).sort((a,b) => b.localeCompare(a,'en',{numeric:true}))
      .map(dir => path.join(root,dir));
  } catch { return []; }
}

function pythonDir(base) {
  if (!base || !path.isAbsolute(base)) return;
  const installs=dirs(path.join(base,'Programs','Python'), /^Python3\d+$/)
    .filter(dir => fs.existsSync(path.join(dir,'python.exe')));
  return installs.find(dir=>fs.existsSync(path.join(dir,'Lib','site-packages','playwright','__init__.py'))) || installs[0];
}

function ffmpegDir(base) {
  if (!base || !path.isAbsolute(base)) return;
  const packages = path.join(base,'Microsoft','WinGet','Packages');
  for (const root of dirs(packages,/^Gyan\.FFmpeg_/i)) {
    for (const build of dirs(root,/^ffmpeg-/i)) {
      const bin = path.join(build,'bin');
      if (fs.existsSync(path.join(bin,'ffmpeg.exe'))) return bin;
    }
  }
}

// Only the test runner changes its own search path. Installed tools on PATH win.
if (process.platform === 'win32' && process.execArgv.includes('--test')) {
  const base = process.env.LOCALAPPDATA;
  const dirs = [process.env.PATH,pythonDir(base),ffmpegDir(base)].filter(Boolean);
  process.env.PATH = dirs.join(path.delimiter);
}
module.exports = { pythonDir, ffmpegDir };
