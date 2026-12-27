'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const launches=require('../terminal-launch');

function fixture(t) {
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'launch-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true}));
  const hub={baseDir,terms:new Map(),termInfo:({id,startedAt})=>({id,startedAt})};
  const input={launchId:require('node:crypto').randomUUID(),kind:'cmd',folders:{primaryCwd:'secret',referenceDirs:['ref']}};
  const start=async launchStamp=>{
    const term={id:'1',meta:{launchStamp},startedAt:99,exited:null};
    hub.terms.set(term.id,term);
    return [200,{...hub.termInfo(term),isolatedBranch:'hub-branch-example'}];
  };
  return {hub,input,start,launch:launches(hub)};
}

test('concurrent starts, read-only lookup, nested argument conflict and recycled terminal',async t=>{
  const {hub,input,start,launch}=fixture(t);
  assert.equal((await launch(input))[1].code,'DELIVERY_MISSING');
  const first=launch(input,start);
  assert.deepEqual(await launch(input,assert.fail),await first);
  const dir=path.join(hub.baseDir,'data','terminal-launches');
  assert.doesNotMatch(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8'),/secret/);
  const again=launches(hub);
  const replay=(await again(input,assert.fail))[1];
  assert.equal(replay.replayed,true);
  assert.equal(replay.isolatedBranch,'hub-branch-example');
  assert.equal((await again({...input,folders:{...input.folders,referenceDirs:['other']}},assert.fail))[1].code,'DELIVERY_CONFLICT');
  assert.equal((await again(input,assert.fail,true))[1].code,'DELIVERY_CONFLICT');
  hub.terms.get('1').startedAt++;
  assert.equal((await again(input,assert.fail))[1].code,'TERMINAL_CHANGED');
});

test('restart between ConPTY launch and receipt save only accepts the matching PTY',async t=>{
  const {hub,input,start,launch}=fixture(t);
  await assert.rejects(launch(input,async stamp=>{
    await start(stamp);
    throw Error('lost connection');
  }));
  const again=launches(hub);
  assert.equal((await again(input,assert.fail))[1].id,'1');
  hub.terms.get('1').exited=0;
  assert.equal((await again(input))[1].code,'TERMINAL_CHANGED');
  hub.terms.clear();
  assert.equal((await again(input,assert.fail))[1].code,'DELIVERY_UNKNOWN');
});

test('launch polling does not join an unfinished launch or accept a different target',{timeout:3000},async t=>{
  const {input,start,launch}=fixture(t);
  const gate=Promise.withResolvers();
  const first=launch(input,async stamp=>{await gate.promise;return start(stamp)},true);
  try{
    assert.deepEqual(await launch(input,null,true,true),[202,{ok:false,code:'DELIVERY_PENDING'}]);
    assert.equal((await launch(input,null,false,true))[1].code,'DELIVERY_CONFLICT');
  }finally{gate.resolve()}
  assert.equal((await first)[1].id,'1');
  assert.equal((await launch(input,null,true,true))[1].id,'1');
});
