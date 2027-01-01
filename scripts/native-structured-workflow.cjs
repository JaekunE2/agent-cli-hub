'use strict';
const a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({api,dir,host,key})=>{
  const prior={HUB_DIR:process.env.HUB_DIR,CCD_PORT:process.env.CCD_PORT};
  let app;
  try{
    process.env.HUB_DIR=dir;process.env.CCD_PORT=String(host.port);
    const c=await import('../apps/ai-relay/config.mjs');
    a.ok(c.hubDir===dir&&c.hub===host.port&&c.local==='127.0.0.1','isolated workflow only');
    app=await import('../apps/ai-relay/integrated-agents.mjs');
  }finally{for(const [k,v] of Object.entries(prior))if(v==null)delete process.env[k];else process.env[k]=v}
  const plan=await import('../apps/ai-relay/integrated-plan.mjs');
  for(const raw of ['secret=fixture-private-value','"api_key":"fixture-private-value"','github_pat_'+'a'.repeat(21),
    'Authorization: Bearer '+'z'.repeat(20),'-----BEGIN PRIVATE KEY-----','xoxb-'+'b'.repeat(10)]){
    a.throws(()=>plan.clean(raw,200));
  }
  const set=mode=>api({mode:'off',allowedAgents:[],maxCallsPerDay:1,maxCallsPerSession:1,relay:{
    mode,allowedAgents:['codex']}},200,{},{} ,'delegation/config');
  const base={question:'test 🚀\n한글',agent:'codex',caller:'ai',stream:false,allowReadTools:false,
    workflowId:randomUUID(),issuedAt:Date.now()};
  const sign=b=>app.signWorkflow(key,b);
  const proof=sign(base);
  a.match(proof,/^[0-9a-f]{64}$/); // Rust verifies the exact signed bytes below.
  const ask=(b,status=200,p=sign(b),h={})=>api(b,status,{},{
    'x-relay-workflow':p,...h},'transcript/sidechat');
  await set('auto');
  const get=()=>api(null,200,{},{} ,'delegation/state');
  const daily=(await get()).dailyCount;
  for(const patch of [{depth:1},{allowReadTools:true},{model:'other'},{sessionId:'secret'},
    {stream:true},{issuedAt:1},{agent:'agy'}])await ask({...base,...patch},403);
  for(const header of [{'x-real-ip':'192.0.2.1'},{'x-hub-relay-role':'owner'},{origin:'http://127.0.0.1:'+host.port}]){
    await ask(base,403,proof,header);
  }
  await ask({...base,question:'changed'},403,proof);
  await ask(base,403,'0'.repeat(64));
  await api(base,403,{},{} ,'transcript/sidechat');
  a.equal((await ask(base)).reply,'synthetic CLI answer');
  await ask(base,409);
  const call=app.connect({id:randomUUID()},()=>false);
  a.equal(await call('codex','test',()=>{}),'synthetic CLI answer');
  await require('./native-structured-workflow-policy.cjs')({base,ask,set,get,api,daily});
};
