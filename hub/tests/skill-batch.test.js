'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const batch=require('../skill-batch'),cache=require('../skill-cache');
test('active-only batch, nested skills, durable hash hits and changed dependencies',async t=>{
  const vaultDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'vault-check-'));
  const skills=['main','bundle','disabled','later'].map(name=>({name,enabled:name!=='disabled'}));
  const vault={getState:()=>({vaultDir,skills})};
  t.after(()=>{
    fs.rmSync(vaultDir,{recursive:true,force:true});
    fs.rmSync(cache.dir(vaultDir),{recursive:true,force:true});
  });
  function put(file,text='example'){
    const dest=path.join(vaultDir,'skills',file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,text);
  }
  for(const name of ['main','bundle/a','bundle/b','disabled','later'])put(name+'/SKILL.md');
  const calls=[];
  const evaluate=async name=>{
    calls.push(name);
    skills[3].enabled=false;
    return {status:name==='b'?'failed':'passed',missing:[]};
  };
  async function run(){
    const b=batch(vault,evaluate),j=b.start();
    assert.equal(j,b.start());
    while(j.running)await delay(5);
    assert.equal(j.error,undefined);
    return j.rows;
  }
  await run();
  assert.deepEqual(calls,['main','a','b']);
  assert.equal(batch(vault).status().rows.length,3);
  assert.ok((await run()).every(r=>r.skipped));
  assert.equal(calls.length,3);
  put('bundle/b/scripts/test.js');
  await run();
  put('bundle/b/scripts/test.js','changed');
  await run();
  assert.deepEqual(calls.slice(3),['b','b']);
  assert.equal(cache.read(vaultDir,'disabled'),null);
  await assert.rejects(require('../vault-skill-check')(vault,'disabled'),/활성/);
});
