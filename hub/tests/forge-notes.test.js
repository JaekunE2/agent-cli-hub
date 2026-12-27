'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const action=require('../forge-action');
const {reviews}=require('../forge-review');

test('three GitHub sources, dirty read, stale block, idempotent review-only cards', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-notes-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const projects=require('../projects')(path.join(dir,'projects.json'));
  const p=projects.save({name:'Review',cwd:dir,goal:'',autopilot:true,termIds:[],tasks:[]});
  const hub={projects,submitProjectImprovement:data=>require('../project-improvement')(projects,data,assert.fail)};
  const sha='a'.repeat(40),repo='org/repo',branch='work',base='https://github.com/'+repo;
  const site={repo,branch,base,call:async route=>{
    if(route.startsWith('/pulls?'))return [{number:8,head:{ref:branch,sha,repo:{full_name:repo}}}];
    if(route.startsWith('/pulls/8/reviews?'))return [{id:1,body:'review',commit_id:sha},{id:2,body:'x',state:'DISMISSED'}];
    if(route.startsWith('/issues/'))return [{id:1,body:'discussion'}];
    return [{id:1,body:'old',commit_id:'old'},{id:2,body:'line'}];
  }};
  let clean='';
  const run=(note)=>action(hub,p,dir,note?{action:'register',number:8,noteId:note.id,text:note.text,
    commit:sha,base,branch}:{action:'inspect'},site,async()=>clean);
  const {notes}=await run();
  assert.deepEqual(notes.map(n=>n.id),[1,2,'review:1','discussion:1']);
  await assert.rejects(run(notes[1]),/커밋/);
  clean=sha;
  await assert.rejects(run(notes[0]),/변경/);
  for(const note of notes.slice(1))assert.deepEqual(await run(note),await run(note));
  const cards=projects.list()[0].tasks;
  assert.equal(cards.length,3);
  assert.ok(cards.every(t=>t.autoExclude && t.stage==='planned'));
});
test('GitLab skips system events and retains the source line and commit',async()=>{
  const notes=await reviews({lab:true,call:async()=>[{id:3,body:'x',system:true},
    {id:4,position:{new_path:'a.js',new_line:7,head_sha:'old'},body:'here'}]},1,'new');
  assert.deepEqual(notes,[{id:4,text:'a.js 7 here',kind:'note',stale:true}]);
});
