'use strict';
const a=require('node:assert/strict');
module.exports=async(page,base,calls,unexpected)=>{
  const root='/api/webapps/ai-relay/';
  let first=true,reject=true;
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url()),p=u.pathname;
    const deny=reason=>{unexpected.push(reason);return r.abort()};
    if(u.origin!==base)return deny('external');
    if(p.startsWith('/api/dots/'))return p==='/api/dots/app'?
      r.fulfill({contentType:'text/html',body:'<!doctype html>'}):r.fulfill({json:{}});
    if(/^\/api\/(?:term\/send|transcript\/sidechat|plugins\/pickle\/add)/.test(p))return deny('delivery');
    if(!p.startsWith(root))return r.continue();
    if(req.headers()['x-ai-workflow']||req.headers()['x-ai-relay'])return deny('legacy headers');
    if(p.startsWith(root+'view/')){
      if(req.method()!=='GET'||req.headers()['x-token']||
        [...u.searchParams.keys()].some(k=>!['integrated','compact','theme','duet','bird','grok'].includes(k)))
        return deny('asset credentials');
      return r.continue();
    }
    if(p!==root+'team'||u.search||req.method()!=='POST')return deny('team route');
    const body=req.postDataJSON(),{action,value}=body;
    a.deepEqual(Object.keys(body).sort(),['action','value']);
    a.doesNotMatch(JSON.stringify(body),/token|secret|credential|password/i);
    calls.push(body);
    const send=json=>r.fulfill({json});
    if(action==='integrated'&&value.op==='start'&&value.mode==='discussion'){
      a.deepEqual(value.members,['Dots','Muse']);
      a.equal(value.goal,'합성 초안');
      return send({error:'합성 토의 거절'});
    }
    if(action==='integrated'&&!value.op){
      if(first){first=false;return send({error:'합성 연결 실패'})}
      return send({reviewLimit:10,missionApi:1});
    }
    if(action==='mission'&&!value.op)return send({job:null});
    if(action!=='direct'||!['duet','grok','bird'].includes(value.name))return deny('unknown action');
    const ok={messages:[],ready:true,enabled:true,busy:false};
    if(value.op==='state'||value.op==='connect')return send(ok);
    if(value.op!=='send')return deny('unknown operation');
    if(reject){reject=false;return send({error:'합성 요청 미접수'})}
    return send({...ok,messages:[{text:value.text,reply:'합성 응답'}]});
  });
};
