'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const watcher=require('../forge-watch');
const commit='1'.repeat(40),branch='dev';
for(const lab of [false,true])test('review card opt-in, restart, drift and cancellation '+(lab?'GitLab':'GitHub'),async t=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'review-watch-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const project={id:'p',cwd:baseDir,currentVersion:'1.0'};
  const notes=[{id:1,body:'existing'}],cards=[];
  const hub={baseDir,projects:{list:()=>[project]},submitProjectImprovement:async data=>{
    cards.push(data);
    return {status:200,result:{taskId:'card'}};
  }};
  const ref=lab?{iid:3,source_branch:branch,source_project_id:2,target_project_id:2,sha:commit}
    :{number:3,head:{ref:branch,repo:{full_name:'org/app'},sha:commit}};
  let head=commit,reads=0,stop=false,watch;
  const site={base:'https://example.invalid/org/app',repo:'org/app',branch,lab,call:async(route,body)=>{
    assert.equal(body,undefined);
    if(route.startsWith('/issues/')||route.includes('/reviews')) return [];
    if(/comments|notes/.test(route)){
      if(stop && ++reads===2)watch.configure(project,null,baseDir,null,false);
      return notes;
    }
    return [ref];
  }};
  const create=()=>watcher(hub,async()=>site,async()=>head);
  watch=create();
  watch.configure(project,null,baseDir,{ref:{number:3},base:site.base,commit,branch,notes},true);
  notes.push({id:2,body:'review'});
  head='other';
  await watch.tick();
  assert.equal(cards.length,0);
  head=commit;
  await Promise.all([watch.tick(),watch.tick()]);
  watch=create();
  await watch.tick();
  assert.equal(cards.length,1);
  assert.equal(cards[0].action,'register');
  assert.match(cards[0].prompt,/review/);
  notes.push({id:3,body:'after'});
  stop=true;
  await watch.tick();
  assert.equal(cards.length,1);
  assert.equal(watch.get(project,null),undefined);
});
