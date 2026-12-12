'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const replay=require('../preview-replay');

test('replay is limited to one workspace, expires, and never replays manual or unsaved changes',()=>{
  let now=0;
  const cache=replay(()=>now);
  const run={id:'id',key:'scope',scope:{},site:{entry:'a.js',dynamic:true},
    recipe:{actions:[{type:'fill',selector:'input',text:'only in memory'}],expected:'done'}};
  const read=()=>cache.read('scope','id',true);
  cache.save(run);
  assert.throws(()=>cache.read('other','id',true));
  assert.throws(()=>cache.read('scope','id',false),/--node-app/);
  run.recipe.actions.pop();
  assert.equal(read().actions[0].text,'only in memory');
  now+=30*60*1000;
  assert.throws(read);
  cache.save(run);
  cache.save({...run,assisted:true});
  assert.throws(read);
  cache.save({...run,rules:new Map([['button','red']])});
  assert.throws(read);
  cache.save({...run,scope:{candidate:'id'}});
  assert.throws(read);
});

test('test inputs are never in the report and do not survive restarting Hub',t=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-replay-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const store=require('../preview-history'),h=store(root),scope={term:1,startedAt:10};
  const key=h.key(root,scope),id=require('node:crypto').randomUUID();
  const row=h.save({id,key,scope,site:{entry:'index.html'},recipe:{actions:[],expected:'private'}},[]);
  assert.equal(row.replayable,true);
  assert.doesNotMatch(JSON.stringify(h.list(key)),/private/);
  const interactive={id:require('node:crypto').randomUUID(),key,video:{},scope:{...scope,op:'open'},site:{entry:'index.html'}};
  const save=expected=>h.save({...interactive,recipe:{actions:[],expected}},[]);
  const one=save('first'),two=save('second');
  assert.notEqual(one.id,two.id);
  assert.equal(h.replay(key,one).expected,'first');
  assert.equal(h.replay(key,two).expected,'second');
  assert.equal(h.list(key)[0].video,false);
  h.video(interactive);
  assert.ok(h.list(key).slice(0,2).every(r=>r.video && r.videoId===interactive.id));
  const next=store(root);
  assert.equal(next.list(key)[0].replayable,false);
  assert.throws(()=>next.replay(key,{id}),/만료/);
});
