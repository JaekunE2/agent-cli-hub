'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {identity,encrypt} = require('../plugins/mobile-web/push-wire');
const {validate} = require('../plugins/mobile-web/push-store');

// Public RFC 8291 section 5 interoperability vector.
const keys = {
  p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth:'BTBZMqHH6r4Tts7J_aSIgg',
};
const bytes = text => Buffer.from(text,'base64url');
test('RFC 8291 ciphertext matches the published record, normal sends use fresh salt and ECDH',()=>{
  const expected = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml'+
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT'+
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
  const text = 'When I grow up, I want to be a watermelon';
  const body = encrypt(keys,text,bytes(expected).subarray(0,16),bytes('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'));
  assert.equal(body.toString('base64url'),expected);
  assert.notDeepEqual(encrypt(keys,text),encrypt(keys,text));
  assert.throws(()=>encrypt(keys,'a'.repeat(3994)));
});

test('VAPID proof verifies against the stable public key using a raw ES256 signature',()=>{
  const first = identity(), next = identity(first.secret);
  const aud = 'https://fcm.googleapis.com';
  const [,token,sig,pub] = /^vapid t=(.+\..+)\.([^.]+), k=(.+)$/.exec(next.authorization(aud));
  assert.equal(pub,first.publicKey);
  const json = text => JSON.parse(bytes(text));
  const [head,data] = token.split('.').map(json);
  assert.equal(head.alg,'ES256');
  assert.equal(data.aud,aud);
  assert.ok(data.exp>Date.now()/1000 && data.exp<Date.now()/1000+86400);
  const key = crypto.createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:first.secret.x,y:first.secret.y}});
  assert.ok(crypto.verify('sha256',Buffer.from(token),{key,dsaEncoding:'ieee-p1363'},bytes(sig)));
});

test('only known HTTPS push services and valid P-256 points are accepted',()=>{
  for (const host of ['fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com','wns.notify.windows.com']) {
    const endpoint = 'https://'+host+'/send/id';
    assert.deepEqual(validate({endpoint,keys,extra:'discard'}),{endpoint,keys});
    assert.ok(!validate({endpoint,keys:{...keys,auth:'a'}}));
    assert.ok(!validate({endpoint,keys:{...keys,p256dh:Buffer.alloc(65,4).toString('base64url')}}));
  }
  for (const endpoint of ['http://fcm.googleapis.com/abc','https://user@fcm.googleapis.com/abc',
    'https://fcm.googleapis.com.local/abc','https://127.0.0.1/abc','https://fcm.googleapis.com:999/abc',
    'https://notpush.services.mozilla.com/abc','https://web.push.apple.com/abc#leak'])
    assert.ok(!validate({endpoint,keys}));
});
