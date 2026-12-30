'use strict';
const a=require('node:assert/strict');
const root='/api/plugins/pickle';
module.exports=async(exec,cli,cwd,env,calls)=>{
  const invoke=async(...args)=>(await exec(cli,['pickle',...args,'--json'],{cwd,env,windowsHide:true})).stdout.trim();
  const last=()=>calls.at(-1);
  const data=JSON.parse(await invoke('ls'));
  a.deepEqual(data.map(v=>v.id),['P1']);
  a.equal(JSON.parse(await invoke('ls','--all')).length,2);
  await invoke('add','source','message','--title','Title');
  a.equal(last()[2],root+'/add');
  a.equal(last()[1].text,'source message');
  await invoke('say','P1','reply');
  a.equal(last()[1].id,'P1');
  a.equal(last()[2],root+'/say');
  await invoke('drop','P1');
  a.equal(last()[1].status,'dropped');
  await invoke('config','--reset');
  a.equal(last()[1].reset,true);
  const out=await invoke('url');
  a(!out.includes('SECRET_SENTINEL'));
  await invoke('sessions','--mode','ask');
  a.equal(last()[1].mode,'ask');
  await invoke('deny','s1');
  a.deepEqual(last()[1],{id:'S1',ok:false});
  await invoke('unshare','t:8');
  a.deepEqual(last()[1],{term:'t:8',on:false});
  await invoke('phone','GET','/ui?compact=1','--device','device-1');
  a.equal(last()[2],root+'/android/device-1/api/ui?compact=1');
  await invoke('phone','POST','/tap','{"i":2}');
  a.equal(last()[1].i,2);
  a.equal(last()[2],root+'/android/api/tap');
  await a.rejects(invoke('phone','GET','/../other'));
  await a.rejects(invoke('phone','GET','/%2e%2e/other'));
  await a.rejects(invoke('phone','GET','/info','--device','../'));
  await invoke('handoff','cancel','H8');
  a.equal(last()[2],root+'/handoff/cancel');
  a.equal(last()[1].id,'H8');
};
module.exports.response={
  address:'SECRET_SENTINEL',local:'SECRET_SENTINEL',
  items:[{id:'P1',status:'doing'},{id:'P2',status:'done'}]
};
