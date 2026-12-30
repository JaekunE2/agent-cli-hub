'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function checkIcon(file) {
  const ico = fs.readFileSync(path.join(__dirname,'../../desktop/icons/icon.ico'));
  const fd = fs.openSync(file,'r');
  const bytes = Buffer.alloc(Math.min(fs.statSync(file).size, 1024 * 1024));
  try {
    fs.readSync(fd,bytes,0,bytes.length,0);
  } finally { fs.closeSync(fd); }
  const sizes = new Set();
  // NSIS stores its icons in the launcher stub. Tauri's resources follow its code.
  let image = bytes;
  for(let i=6; i<6+ico.readUInt16LE(4)*16; i+=16) {
    const start = ico.readUInt32LE(i+12);
    const icon = ico.subarray(start,start+ico.readUInt32LE(i+8));
    const width = ico[i] || 256;
    if(!image.includes(icon) && image === bytes && fs.statSync(file).size>bytes.length)
      image = fs.readFileSync(file);
    assert(icon.length && image.includes(icon),path.basename(file)+' missing Hub icon '+width);
    sizes.add(width);
  }
  for(const width of [16,24,32,48,64,256]) assert(sizes.has(width));
  console.log('Verified Hub icons:',path.basename(file),[...sizes].join(', '));
}
if(require.main===module) for(const file of process.argv.slice(2)) checkIcon(file);
module.exports=checkIcon;
