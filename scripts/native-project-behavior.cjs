'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,get,cwd,key,relay})=>{
  const root=path.join(cwd,'workspace');
  fs.mkdirSync(root);
  const post=async(s,b,status=200)=>{
    const r=await h.api('projects'+s,{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify(b)});
    const v=await r.json();a.equal(r.status,status,(v.error||'')+' '+r.status);return v;
  };
  const t={id:'sample',title:'검토',stage:'review',after:[],writePaths:[]};
  const {project:p}=await post('',{cwd:root,name:'합성',termIds:[],tasks:[t],agent:'codex'});
  const endpoint='/behavior-verification',select={project:p.id,task:t.id};
  const board=()=>get(endpoint+'?'+new URLSearchParams(select));
  const {taskScope}=await board();
  const run=(b,status)=>post(endpoint,{...select,taskScope,...b},status);
  const input={behavior:'합성 테스트',path:'works.test.cjs'};
  const file=path.join(root,input.path);
  fs.writeFileSync(file,"require('node:test')('check',()=>{})");
  await run(input,400);
  const st=fs.statSync(root,{bigint:true});
  const binding={path:root,source:root,key:process.platform==='win32'?root.toLowerCase():root,
    identity:st.dev+':'+st.ino};
  fs.writeFileSync(path.join(cwd,'data/workspace-contexts.json'),JSON.stringify({schemaVersion:1,
    trustedFolders:[{id:'trusted',binding}],sessionFolders:{},trustRevision:1}),{flag:'wx'});
  await run({...input,path:'../works.test.cjs'},400);
  await run({...input,taskScope:{...taskScope,attempt:'older'}},409);
  const {run:one}=await run(input);
  a.equal(one.workspace,undefined);
  a.equal(one.status,'pass');
  a.equal((await board()).behavior,'pass');
  const {run:two}=await run({previousId:one.id});
  a.equal(two.group,one.group);
  fs.writeFileSync(file,"require('node:test')('secret-test',()=>{throw Error('secret-title')})");
  await run({previousId:one.id},409);
  const {run:failed}=await run(input);
  a.equal(failed.status,'fail');
  const current=await board();
  a.equal(current.behavior,'fail');
  a.ok(!JSON.stringify(current).includes('secret-title'));
  fs.writeFileSync(file,"require('node:test').skip('skipped',()=>{})");
  a.equal((await run(input)).run.status,'unknown');
  await require('./native-behavior-scope.cjs')({h,cwd,key,root,input,relay});
  await require('./native-project-dirty-evidence.cjs')({root,post,get});
  console.log('PASS opt-in test, trust, traversal, attempt, evidence, repeat, changed file, failure and skip');
};
