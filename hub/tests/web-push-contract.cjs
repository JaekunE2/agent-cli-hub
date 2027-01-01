'use strict';
const {isDeepStrictEqual}=require('node:util');
const assert=require('node:assert/strict');
const {subscription}=require('./web-push-fixture');

// UI contract only. Native push::tests::interop covers encrypted delivery.
module.exports=()=>{
  const {sub}=subscription();
  const publicKey=subscription('server').sub.keys.p256dh;
  const push={enabled:false},tests=[];
  async function request(req,send){
    if(req.headers['x-token']!=='fixture')return send(403,{error:'auth'});
    if(req.method==='GET')return send(200,{publicKey});
    if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))
      return send(403,{error:'auth'});
    const body=await require('node:stream/consumers').json(req);
    if(!isDeepStrictEqual(body.subscription,sub))return send(400,{error:'subscription'});
    if(body.action==='subscribe'){
      if(body.publicKey!==publicKey)return send(409,{error:'key'});
      push.enabled=true;
    }else if(body.action==='unsubscribe')push.enabled=false;
    else if(body.action==='test'){
      if(!push.enabled)return send(410,{error:'expired'});
      tests.push(body);
      return send(200,{accepted:true});
    }else if(body.action!=='status')return send(400,{error:'action'});
    return send(200,push);
  }
  return {sub,push,tests,request};
};

// Exercise the installed worker with no browser permission or system notification.
module.exports.notice=(worker,payload)=>worker.evaluate(async data=>{
  const seen=[],tasks=[];
  const event=new PushEvent('push',{data:JSON.stringify(data)});
  Object.defineProperty(event,'waitUntil',{value:task=>tasks.push(task)});
  self.registration.showNotification=async(title,{body,tag,data})=>{
    seen.push({title,body,tag,data});
  };
  try{
    self.dispatchEvent(event);
    if(tasks.length!==1)throw Error('Push handler must extend the event lifetime');
    await Promise.all(tasks);
    return seen;
  }finally{delete self.registration.showNotification}
},payload);

module.exports.verifyTest=async(site,page,prefix='')=>{
  assert.ok(isDeepStrictEqual(site.tests,[{action:'test',subscription:site.sub}]));
  const url=await page.evaluate(async()=>(await navigator.serviceWorker.ready).active.scriptURL);
  const worker=page.context().serviceWorkers().find(w=>w.url()===url);
  assert.ok(worker,'active push worker');
  const notices=await module.exports.notice(worker,{status:site.tests[0].action});
  assert.deepEqual(notices,[{title:'Agent CLI Hub',body:'이 기기에서 세션 알림을 받을 수 있습니다.',
    tag:'hub-'+prefix+'test',data:{target:''}}]);
};
