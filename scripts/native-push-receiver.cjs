'use strict';
// Local receiver fixture only. No service URLs are contacted and no material is logged.
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const raw=s=>Buffer.from(s,'base64url');
const {once}=require('node:events');
async function verify(){
  const {sub,decrypt}=require('../hub/tests/web-push-fixture').subscription();
  const signer=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  const key=signer.export({format:'jwk'});
  process.stdout.write(JSON.stringify({key,keys:sub.keys})+'\n');
  let data='';
  process.stdin.setEncoding('utf8').on('data',s=>{data+=s});
  await once(process.stdin,'end');
  const {header,payload}=JSON.parse(data);
  const [,token,publicKey]=/^vapid t=([^,]+), k=(.+)$/.exec(header);
  const parts=token.split('.');
  assert(raw(publicKey).equals(Buffer.concat([Buffer.of(4),raw(key.x),raw(key.y)])));
  const valid=crypto.verify('sha256',Buffer.from(parts[0]+'.'+parts[1]),
    {key:crypto.createPublicKey(signer),dsaEncoding:'ieee-p1363'},raw(parts[2]));
  assert(valid&&JSON.parse(raw(parts[1])).aud==='https://fcm.googleapis.com');
  const bytes=raw(payload);
  assert(bytes.readUInt32BE(16)===4096&&bytes[20]===65);
  assert(decrypt(bytes).title==='테스트 작업');
}
verify().catch(()=>{process.exitCode=1});
