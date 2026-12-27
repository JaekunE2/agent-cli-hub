'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {forge}=require('../forge'),action=require('../forge-action'),watch=require('../forge-watch');

for(const lab of [false,true])test((lab?'GitLab':'GitHub')+' review pagination and retry',async t=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'review-pages-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const project={id:'p',cwd,currentVersion:'1'},branch='dev',sha='a'.repeat(40);
  const ref=lab?{iid:2,source_project_id:1,target_project_id:1,source_branch:branch,sha}:
    {number:2,head:{ref:branch,repo:{full_name:'org/app'},sha}};
  const note=id=>({id,body:'review '+id});
  const first=Array.from({length:100},(_,i)=>note(i+10));
  const last=[note(109),note(110)];
  let broken=false,drift=false;
  const site=forge('https://'+(lab?'gitlab':'github')+'.com/org/app',async(url,opts)=>{
    const {hostname,pathname,searchParams}=new URL(url);
    assert.equal(hostname,lab?'gitlab.com':'api.github.com');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.body,undefined);
    if(pathname.includes('/issues/')||pathname.endsWith('/reviews'))return {ok:true,json:()=>[]};
    if(!/notes|comments/.test(pathname))return {ok:true,json:()=>[ref]};
    const page=Number(searchParams.get('page'));
    if(drift && page===3)(lab?ref:ref.head).sha='changed';
    if(page===2 && broken)return {ok:false,status:503};
    const headers=new Map();
    if(page===2)headers.set(lab?'x-next-page':'link',lab?'3':'<https://other.invalid/>; rel="next"');
    return {ok:true,headers,json:()=>[null,first,last,[note(111)]][page]};
  },{});
  site.branch=branch;
  const attempts=[];
  const hub={baseDir:cwd,projects:{list:()=>[project]},submitProjectImprovement:async data=>{
    attempts.push(data.requestId);
    return {status:attempts.length===1?503:200,result:{taskId:'card'}};
  }};
  const clean=async()=>sha;
  const create=()=>watch(hub,async()=>site,clean);
  const data=await action(hub,project,cwd,{action:'inspect'},site,clean);
  assert.equal(data.notes.length,102);
  const w=create();
  w.configure(project,null,cwd,data,true);
  first[0]=note(9);
  last.push(note(9),note(112));
  broken=true;
  await w.tick();
  assert.deepEqual(attempts,[]);
  broken=false;
  await w.tick();
  assert.equal(attempts.length,2);
  assert.deepEqual(w.get(project,null).seen.slice(-2),[111,112]);
  first[0]=note(10);
  await create().tick();
  await create().tick();
  assert.equal(attempts.length,3);
  assert.equal(attempts[0],attempts[2]);
  assert.notEqual(attempts[0],attempts[1]);
  const retry=create(),tmp=path.join(cwd,'data','review-watch.json.tmp');
  last.push(note(113));
  fs.mkdirSync(tmp);
  await retry.tick();
  assert.ok(!retry.get(project,null).seen.includes(113));
  fs.rmdirSync(tmp);
  await retry.tick();
  assert.equal(attempts.length,5);
  assert.equal(attempts[3],attempts[4]);
  drift=true;
  await assert.rejects(action(hub,project,cwd,{action:'register',base:site.base,branch,
    commit:sha,number:2,noteId:111,text:'review 111'},site,clean),/커밋/);
  assert.equal(attempts.length,5);
});

for(const lab of [false,true])test((lab?'GitLab':'GitHub')+' request pages, permissions and batch drift',async()=>{
  const sha='a'.repeat(40),branch='dev',key=lab?'iid':'number';
  const ref=lab?{iid:2,source_project_id:1,target_project_id:1,source_branch:branch,sha}:
    {number:2,head:{ref:branch,repo:{full_name:'org/app'},sha}};
  const fork=lab?{iid:1,source_branch:branch}:{number:1,head:{ref:branch,repo:{full_name:'fork/app'}}};
  let second=[ref],denied=false,writes=0;
  const site=forge('https://'+(lab?'gitlab':'github')+'.com/org/app',async(url,opts)=>{
    if(opts.body)writes++;
    const {pathname,searchParams}=new URL(url);
    if(pathname.includes('/issues/')||pathname.endsWith('/reviews'))return {ok:true,json:()=>[]};
    if(/notes|comments/.test(pathname))return {ok:true,json:()=>[{id:1,body:'one'},{id:2,body:'two'}]};
    if(searchParams.get('page')==='2')return denied?{ok:false,status:403}:{ok:true,json:()=>second};
    const headers=new Map([[lab?'x-next-page':'link',lab?'2':'<https://other.invalid/>; rel="next"']]);
    return {ok:true,headers,json:()=>[fork]};
  },{});
  site.branch=branch;
  const {lookup}=require('../forge-review');
  assert.equal(await lookup(site),ref);
  second=[fork];
  await assert.rejects(lookup(site),/페이지/);
  second=[ref,{...ref,[key]:3}];
  await assert.rejects(lookup(site),/여러 요청/);
  second=[ref];
  denied=true;
  await assert.rejects(lookup(site),/403/);
  denied=false;
  await assert.rejects(site.call(lab?'/merge_requests':'/pulls',{}),/TOKEN/);
  assert.equal(writes,0);
  const saved=[],hub={submitProjectImprovement:async()=>{
    (lab?ref:ref.head).sha='changed';
    return {status:200};
  }};
  const run=()=>action(hub,{id:'p'},'.',{action:'register',base:site.base,branch,commit:sha,number:2},
    site,async()=>sha,()=>true,{pending:new Map([[1,'one'],[2,'two']]),saved:id=>saved.push(id)});
  site.unchanged=async()=>false;
  await assert.rejects(run(),/변경/);
  assert.deepEqual(saved,[]);
  site.unchanged=async()=>true;
  await assert.rejects(run(),/커밋/);
  assert.deepEqual(saved,[1]);
});
