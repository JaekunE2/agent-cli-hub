'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ECDH, randomUUID } = require('node:crypto');
const { identity } = require('./push-wire');

// A subscriber cannot turn the Hub into a proxy for an arbitrary URL.
function validate(sub) {
  try {
    const {endpoint, keys:{auth,p256dh}} = sub;
    if (typeof endpoint !== 'string' || endpoint.length>3072) return;
    const url = new URL(endpoint);
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
        url.pathname === '/' || url.href !== endpoint) return;
    if (host !== 'fcm.googleapis.com' && host !== 'web.push.apple.com' &&
        !host.endsWith('.push.services.mozilla.com') && !host.endsWith('.notify.windows.com')) return;
    const valid = (key,size) => typeof key === 'string' && key.length === size &&
      Buffer.from(key,'base64url').toString('base64url') === key;
    if (!valid(auth,22) || !valid(p256dh,87)) return;
    const point = Buffer.from(p256dh,'base64url');
    if (point[0] !== 4 || !point.equals(ECDH.convertKey(point,'prime256v1'))) return;
    return {endpoint, keys:{auth,p256dh}};
  } catch { return; }
}

function openStore(dir) {
  const file = path.join(dir,'push.json');
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file,'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (saved !== undefined && (!saved?.key?.d || !Array.isArray(saved.devices))) throw Error('Invalid push store');
  const signer = identity(saved?.key);
  let devices = (saved?.devices || []).map(validate).filter(Boolean);
  function save(next) {
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const tmp = file+'.'+randomUUID()+'.tmp';
    try {
      fs.writeFileSync(tmp,JSON.stringify({key:signer.secret,devices:next}),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
      devices = next;
    } finally { fs.rmSync(tmp,{force:true}); }
  }
  return {signer, save, get devices() { return devices; }};
}
module.exports = {openStore,validate};
