'use strict';
const assert=require('node:assert/strict'),os=require('node:os');
const {syncBuiltinESMExports}=require('node:module');

// Never enumerate the host's network interfaces, probe a port or start a gateway.
async function offline(call){
  const original=os.networkInterfaces;
  os.networkInterfaces=()=>({});
  syncBuiltinESMExports();
  try{return await call()}
  finally{os.networkInterfaces=original;syncBuiltinESMExports()}
}

module.exports=async(dir,port)=>{
  const {controller}=await import('../../apps/ai-relay/control.mjs');
  const {integrated}=await import('../../apps/ai-relay/integrated.mjs');
  const {validate,hub}=await import('../../apps/ai-relay/config.mjs');
  assert.equal(hub,port);
  const config=await controller(dir);
  const actions=[],calls=[];
  const flow=integrated(dir,()=>false,()=>async name=>{
    calls.push(name);
    if(!state.reply)throw Error('합성 응답 실패');
    return state.reply;
  });
  const state={flow,actions,calls,
    saved:()=>JSON.parse(require('node:fs').readFileSync(require('node:path').join(dir,'settings.json'),'utf8')),
    async api(req){
    const {action,settings,value}=req.postDataJSON();
    assert.equal(req.method(),'POST');
    assert.equal(req.headers()['x-ai-relay'],'1');
    actions.push(action==='integrated'?value.op||'refresh':action);
    if(action==='integrated'){
      assert.equal(req.headers()['x-token'],'mock');
      assert.equal(req.headers()['x-ai-workflow'],'1');
      return flow(value);
    }
    if(action==='state')return offline(()=>config({action}));
    assert.equal(settings.enabled,false);
    assert.ok(!value);
    if(action==='test'){
      validate({...settings,enabled:true},[]);
      return {results:{dots:'합성 닷',muse:'합성 Muse'},port:'모의 확인'};
    }
    assert.equal(action,'apply');
    await state.hold;
    return offline(()=>config({action,settings}));
  }};
  return state;
};
