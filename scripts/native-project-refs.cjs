'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async fixture=>{
  const {key,cwd,host,get}=fixture;
  const {id,head,git,write}=await require('./native-git-sample.cjs')(fixture);
  const local=async(op,b,code=200,method='POST')=>{
    const r=await host.api('projects'+op,{method,headers:{'x-token':key,...(b?{'content-type':'application/json'}:{})},
      body:b?JSON.stringify(b):undefined});
    a.equal(r.status,code,method+' '+op+' '+r.status);
    return op.startsWith('/refs/file')?r:r.json();
  };
  const remote=(op,b,method=b?'POST':'GET',role='full')=>
    get('/api/projects'+op,{},method,role,b?Buffer.from(JSON.stringify(b)).toString('base64'):'');
  const {project}=await local('',{name:'receiver',agent:'codex',cwd,termIds:[],linkedProjects:[id],tasks:[]});
  const projectId=project.id,scope={projectId,version:''},name='참고.md',note={...scope,name,text:'hello'};
  const list='/refs?'+new URLSearchParams(scope);
  const read='/refs/file?'+new URLSearchParams({...scope,name});
  const empty=await local(list,null,200,'GET');
  a.equal(path.resolve(empty.dir),path.join(cwd,'data/project-refs',projectId));
  a.deepEqual(empty.files,[]);a.equal(empty.maxFileMb,25);
  const again=await host.api('projects'+list,{headers:{'x-token':key,'content-type':'application/json'}});
  a.equal(again.status,200);
  a.equal((await local('/refs',note)).files[0].size,5);
  const res=await local(read,null,200,'GET');
  a.equal(await res.text(),'hello');
  a.match(res.headers.get('content-type'),/text\/plain/);
  a.ok(res.headers.get('content-security-policy')?.includes('sandbox'));
  for(const name of ['../bad','C:unsafe','folder/file','NUL.txt','.hub-meta'])
    await local('/refs',{...note,name},400);
  await local('/refs',{...note,version:'1.2.3'},400);
  await local('/refs',{...scope,name:'bad',contentBase64:'!'},400);
  const pin=await local('/refs',{...scope,name,pin:true});
  a.equal(pin.files[0].pinned,true);
  const ctx={local,remote,note,empty,list,read,name,scope};
  await require('./native-project-refs-relay.cjs')(ctx);
  await require('./native-project-contract.cjs')({...ctx,id,cwd,head,git,write});
  await local('/refs',{...scope,name},200,'DELETE');
  await local(read,null,404,'GET');
  a.deepEqual(JSON.parse(fs.readFileSync(path.join(empty.dir,'.hub-meta/pins.json'))),[]);
  console.log('PASS scoped project refs, preview, pin, invalid paths, relay privacy and committed contracts');
};
