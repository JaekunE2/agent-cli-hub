'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,sid,h,key,pty,terms,wait})=>{
  const id='110',term='term:'+id,native='session:codex:'+sid,url='https://gitlab.example.test/group/name/-/issues/9';
  const t=await pty('spawn',{id,cmd:process.execPath,cwd:work,args:['-e','process.exit(0)'],
    env:{SystemRoot:process.env.SystemRoot},meta:{agent:'codex',cwd:work}});
  await wait(async()=> (await terms()).find(v=>v.id===id)?.exited===0);
  const invoke=async(k,input,gen=t.startedAt)=>{
    const r=await h.api('sessions/'+encodeURIComponent(k)+'/checks?generation='+gen,input?{
      method:'PUT',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(input)
    }:{});
    return {status:r.status,body:await r.json()};
  };
  const file=k=>path.join(dir,'data/session-checks',encodeURIComponent(k)+'.json');
  a.equal((await invoke(term,null,1)).status,409);
  const start=await invoke(term);
  a.deepEqual(start.body,{revision:0,items:[]});
  const item={text:'작업 목록',done:false,url};
  const save={revision:0,items:[item]};
  a.equal((await invoke(term,save)).status,200);
  a.ok(fs.existsSync(file(term+'@'+t.startedAt)));
  await pty('meta',{id,meta:{sessionId:sid}});
  a.deepEqual((await invoke(native)).body,{revision:1,items:[item]});
  a.ok(!fs.existsSync(file(term+'@'+t.startedAt)));
  const body={revision:1,items:[{...item,done:true}]};
  const both=await Promise.all([invoke(term,body),invoke(native,body)]);
  a.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const expected={...body,revision:2};
  a.deepEqual((await invoke(term)).body,expected);
  for(const bad of [{text:' '},{text:'😀'.repeat(121)},{url:'https://other.test/org/repo/-/jobs/1'},
    {url:'https://gitlab.example.test/org/../repo/-/issues/1'},{url:url+'?query'}]){
    a.equal((await invoke(term,{revision:2,items:[{...item,...bad}]})).status,400);
  }
  a.deepEqual(JSON.parse(fs.readFileSync(file(native),'utf8')),expected);
  a.equal((await invoke('session:claude:'+sid)).status,404);
  await pty('forget',{id});
  a.deepEqual((await invoke(native)).body,expected);
  fs.writeFileSync(path.join(dir,'data/projects.json'),JSON.stringify({hidden:[sid]}));
  a.equal((await invoke(native)).status,404);
  console.log('Native checklist generation, alias, CAS and GitLab checks passed');
};
