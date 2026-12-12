'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {RelayEngine}=require('../../apps/dots-relay/relay-core');
for(const changed of [true,false]) test('restart keeps only unsent replies for the original Dot, changed='+changed,async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let now=1700000000000,relayKey='first';
  const sent=[],items=[];
  const engine=()=>new RelayEngine({stateFile:path.join(dir,'state.json'),nowFn:()=>now,
    hubCall:async(route,{body})=>{
      if(route==='/api/dots/messages')return {ok:true,relayKey,messages:[]};
      if(route==='/api/plugins/pickle')return {ok:true,items};
      if(route==='/api/dots/send')sent.push(body);
      return {ok:true};
    }});
  const first=engine();
  first.ensureThread('P7',{origin:'dots',dotId:'demo'});
  now+=1000;
  items.push({id:'P7',status:'done',messages:[{from:'pickle',at:new Date(now).toISOString(),text:'final answer'}]});
  await first.tick();
  assert.equal(sent.length,0);
  now+=1000;
  const restored=engine();
  if(changed)relayKey='second';
  now+=8000;
  await restored.tick();
  await engine().tick();
  assert.equal(sent.length,changed?0:1);
  if(!changed)assert.match(sent[0].message,/final answer/);
  assert.ok(!fs.readFileSync(first.stateFile,'utf8').includes('final answer'));
});
