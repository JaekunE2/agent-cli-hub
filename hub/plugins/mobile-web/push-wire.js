'use strict';
const crypto = require('node:crypto');
const raw = text => Buffer.from(text,'base64url');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

// RFC 8292: the installation key signs the audience, never the content key.
function identity(jwk) {
  const key = jwk ? crypto.createPrivateKey({key:jwk,format:'jwk'})
    : crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  const secret = key.export({format:'jwk'});
  if (secret.crv !== 'P-256') throw Error('Invalid push identity');
  const publicKey = Buffer.concat([Buffer.of(4),raw(secret.x),raw(secret.y)]).toString('base64url');
  function authorization(aud) {
    const claims = {aud, exp:Math.floor(Date.now()/1000)+3600, sub:'https://github.com/JaekunE2/agent-cli-hub'};
    const token = encode({typ:'JWT',alg:'ES256'})+'.'+encode(claims);
    const sig = crypto.sign('sha256',Buffer.from(token),{key,dsaEncoding:'ieee-p1363'});
    return 'vapid t='+token+'.'+sig.toString('base64url')+', k='+publicKey;
  }
  return {secret,publicKey,authorization};
}

// RFC 8291, one aes128gcm record. A fresh ephemeral key and salt for each recipient.
function encrypt(keys, text, salt=crypto.randomBytes(16), privateKey) {
  const message = Buffer.from(text);
  if (message.length > 3993) throw Error('Push payload too large');
  const peer = raw(keys.p256dh);
  if (peer.length !== 65 || peer[0] !== 4) throw Error('Invalid push key');
  const sender = crypto.createECDH('prime256v1');
  if (privateKey) sender.setPrivateKey(privateKey);
  else sender.generateKeys();
  const pub = sender.getPublicKey();
  const info = Buffer.concat([Buffer.from('WebPush: info\0'),peer,pub]);
  const ikm = crypto.hkdfSync('sha256',sender.computeSecret(peer),raw(keys.auth),info,32);
  const derive = (name,size) => crypto.hkdfSync('sha256',ikm,salt,'Content-Encoding: '+name+'\0',size);
  const cipher = crypto.createCipheriv('aes-128-gcm',derive('aes128gcm',16),derive('nonce',12));
  return Buffer.concat([salt,Buffer.of(0,0,16,0,65),pub,
    cipher.update(message),cipher.update(Buffer.of(2)),cipher.final(),cipher.getAuthTag()]);
}

module.exports = {identity,encrypt};
