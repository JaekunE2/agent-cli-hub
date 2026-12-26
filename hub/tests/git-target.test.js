'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
test('select nested repo from non-Git session, commit and push only to local bare remote',async t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-target-'));
 t.after(()=>{if(path.dirname(cwd)===path.resolve(os.tmpdir())&&path.basename(cwd).startsWith('hub-target-'))
   fs.rmSync(cwd,{recursive:true,force:true});});
 const repo=path.join(cwd,'project'),bare=path.join(cwd,'local.git'),sub=path.join(repo,'src');
 fs.mkdirSync(sub,{recursive:true});
 const git=(...args)=>execFileSync('git',args,{cwd:repo,windowsHide:true}).toString().trim();
 git('init','-q','-b','main');git('init','-q','--bare',bare);
 git('config','user.name','Test');git('config','user.email','test@example.invalid');
 git('remote','add','origin',bare);git('commit','--allow-empty','-qm','initial');
 fs.writeFileSync(path.join(sub,'demo'),'ok');
 const term={id:'2',exited:null,cwd,startedAt:12};
 let result;
 const routes=require('../routes-git-review').createGitReviewRoutes({
  hub:{terms:new Map([['2',term]])},projects:{list:()=>[]},
  gitCheckpoints:require('../git-checkpoints').createGitCheckpoints({dataDir:cwd}),
  inspectGit:require('../git-inspector').inspectGit,body:req=>req.input,
  local:()=>true,authed:()=>true,send:(_,code,data)=>result={code,...data}
 });
 const call=async(op,input)=>{
   const url=new URL('http://localhost/api/git/'+op);
   await routes.handle(url.pathname,url,{method:'POST',input},{});
   return result;
 };
 const owner={term:'2',startedAt:12,revision:0};
 const target=await call('target',{...owner,cwd:sub});
 assert.equal(target.cwd,fs.realpathSync.native(repo));assert.equal(term.cwd,cwd);
 assert.equal((await call('target',{...owner,cwd})).code,400);
 const read=async started=>{
   const url=new URL('http://localhost/api/git/review?view=changes&ownerTerm=2&resolveStarted='+started);
   url.searchParams.set('cwd',cwd);
   await routes.handle(url.pathname,url,{method:'GET'},{});
   return result;
 };
 const joint=await read(12);
 assert.equal(joint.code,200);
 assert.equal(joint.target.cwd,target.cwd);
 assert.equal(joint.target.revision,1);
 assert.equal(joint.untracked[0].path,'src/');
 assert.equal((await read(11)).code,400);
 const nested=await require('../git-inspector').inspectGit(sub,{changesOnly:true});
 assert.deepEqual(nested.untracked,joint.untracked.map(({status,path})=>({status,path})));
 const body={cwd:repo,ownerTerm:'2',ownerStarted:12,targetRevision:1,expectedRoot:repo};
 assert.equal((await call('stage',{...body,file:'src/demo'})).code,200);
 const push={...body,expectedHead:git('rev-parse','HEAD'),expectedBranch:'main',expectedRemote:'',expectedPush:''};
 const url=new URL('http://localhost/api/git/review?view=changes&ownerTerm=2');
 url.searchParams.set('cwd',repo);
 await routes.handle(url.pathname,url,{method:'GET'},{});
 const review=result.review;
 assert.ok(review.staged);
 assert.equal((await call('commit',{...push,message:'test'})).code,400);
 assert.equal((await call('commit',{...push,review,message:'test'})).code,200);
 assert.equal((await call('push',push)).code,400);
 push.expectedHead=git('rev-parse','HEAD');
 assert.equal((await call('push',push)).code,200);
 assert.equal(git('--git-dir='+bare,'show','main:src/demo'),'ok');
 await call('target',{...owner,revision:1,reset:true});
 assert.equal((await call('push',push)).code,400);
});
