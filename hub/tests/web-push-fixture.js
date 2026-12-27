'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const create = require('../plugins/mobile-web/push-service');
function subscription(id='device') {
  const receiver=crypto.createECDH('prime256v1');
  const pub=receiver.generateKeys();
  const auth=crypto.randomBytes(16);
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/'+id,
    keys:{auth:auth.toString('base64url'),p256dh:pub.toString('base64url')}};
  const mac=(key,...values)=>values.reduce((m,v)=>m.update(v),crypto.createHmac('sha256',key)).digest();
  function decrypt(data) {
    const peer=data.subarray(21,86);
    const prk=mac(auth,receiver.computeSecret(peer));
    const ikm=mac(prk,'WebPush: info\0',pub,peer,Buffer.of(1));
    const secret=mac(data.subarray(0,16),ikm);
    const derive=(s,n)=>mac(secret,'Content-Encoding: '+s+'\0\x01').subarray(0,n);
    const decoder=crypto.createDecipheriv('aes-128-gcm',derive('aes128gcm',16),derive('nonce',12));
    decoder.setAuthTag(data.subarray(-16));
    const plain=Buffer.concat([decoder.update(data.subarray(86,-16)),decoder.final()]);
    if (plain.at(-1)!==2) throw Error('Bad record');
    return JSON.parse(plain.subarray(0,-1));
  }
  return {sub,decrypt};
}
function fixture(fetcher,hub={}) {
  const routeBase='/api/plugins/mobile-web';
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-push-'));
  const config={hub,routeBase,dataDir,log(){}};
  const start=()=>create(config,fetcher);
  const push=start();
  async function call(action,subscription,publicKey,service=push) {
    let result;
    const req={method:action?'POST':'GET',headers:{'x-token':'test','content-type':'application/json'}};
    await service.handleApi(routeBase+'/push',null,req,null,async()=>({action,subscription,publicKey}),
      (_,code,obj)=>result={code,...obj});
    return result;
  }
  return {start,push,call,dataDir,close(){
    push.stop();
    fs.rmSync(dataDir,{recursive:true,force:true});
  }};
}
module.exports={subscription,fixture};
