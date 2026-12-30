'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({host,get,key},{dir,file,id,git,write,head},term)=>{
  const owner=term?{ownerTerm:term.id,ownerStarted:term.startedAt}:{id};
  const api=async(local,op,data,code=200,role='full')=>{
    const post=!['review','diff','last-turn'].includes(op);
    const path='git/'+op+(post?'':'?'+new URLSearchParams(data));
    const body=post?JSON.stringify(data):'';
    const res=local?await host.api(path,post?{method:'POST',body,headers:{'x-token':key,'content-type':'application/json'}}:{})
      :await get('/api/'+path,{},post?'POST':'GET',role,Buffer.from(body).toString('base64'));
    a.equal(res.status,code,op+' '+(local?'local':role));
    return local?res.json():JSON.parse(res.body);
  };
  const read=async local=>{
    const v=await api(local,'review',{...owner,...(term?{resolveStarted:term.startedAt}:{})});
    a(v.ok&&v.review?.staged&&!v.readOnly);
    const target=term?{...owner,cwd:v.target.cwd,targetRevision:v.target.revision}:owner;
    const body={...target,expectedRoot:v.root,expectedBranch:v.branch,expectedHead:v.commits[0]?.hash,
      review:v.review,sharedConfirmed:true};
    return {v,body};
  };
  if(process.argv.includes('--checkpoint-only'))return require('./native-git-backup.cjs')({host,dir,git,write,read,api,file});
  if(process.argv.includes('--trees-only'))return require('./native-git-trees.cjs')({host,dir,git,write,read,api,file});
  if(process.argv.includes('--branch-only'))return require('./native-git-branch.cjs')({host,dir,git,write,read,api,file});
  await require('./native-git-range.cjs')({host,dir,git,write,read,api,file});
  if(process.argv.includes('--range-only'))return;
  const {v,body}=await read(false);
  const row=v.untracked.find(r=>r.path==='new.txt');
  const stage={...body,file:row.path,expectedFile:row.seal};
  if(term)await api(false,'stage',{...stage,sharedConfirmed:false},409);
  await api(false,'stage',stage,403,'readonly');
  await api(false,'stage',{...stage,file:'.env'},403);
  await api(false,'stage',{...stage,file:'../outside'},400);
  await api(false,'stage',{...stage,expectedBranch:'outdated'},409);
  const current=fs.readFileSync(dir+'/new.txt');
  write('new.txt','수정되었습니다');
  await api(false,'stage',stage,409);
  write('new.txt',current);
  await api(false,'stage',stage);
  await api(false,'stage',stage,409);
  a(git('diff','--cached','--name-only').includes('new.txt'));
  const local=await read(true);
  await api(true,'unstage',{...local.body,file:'new.txt'});
  a(!git('diff','--cached','--name-only').includes('new.txt'));
  console.log('PASS verified local/relay staging, unstage, read-only, protected paths and stale content');
  await require('./native-git-commit.cjs')({dir,file,git,write,head,read,api});
  await require('./native-git-push.cjs')({dir,git,read,api});
};
