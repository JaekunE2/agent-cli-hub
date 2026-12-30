'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'search-restart-'));
const key=require('node:crypto').randomUUID();
const {id,save,msg}=require('./native-history-data.cjs')(dir);
save('.token',key);
const meta=JSON.stringify({type:'session_meta',payload:{source:'cli',cwd:'persist-case'}})+'\n';
const name=n=>'.codex/sessions/2026/12/01/rollout-test-'+id(n)+'.jsonl';
const body=meta+msg('cache_unique','user')+msg('hello '.repeat(2000)).repeat(9);
const file=save(name(17),body);
const cache=path.join(dir,'data','search-docs-v1');
const snapshot=()=>fs.existsSync(cache)&&fs.readdirSync(cache).find(s=>s.endsWith('.bin'));
async function find(check){
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    const search=async(n=17,q='cache_unique')=>{
      const url='search?agent=codex&session='+id(n)+'&after=-1&screens=0&q='+q;
      const r=await h.api(url);
      assert.equal(r.status,200);
      return r.json();
    };
    await check(search);
  }finally{await h.stop(true)}
}
async function run(){
  if(process.platform!=='win32')return;
  let raw,dest;
  await find(async search=>{
    assert.equal((await search()).sessions.length,1);
    for(let i=0;i<80&&!snapshot();i++)await new Promise(r=>setTimeout(r,25));
    assert(snapshot());
    dest=path.join(cache,snapshot());
    raw=fs.readFileSync(dest);
    for(const value of ['cache_unique',id(17),'persist-case',key])assert(!raw.includes(value));
    assert(raw.length<=256*1024);
  });
  await find(async search=>{
    const result=await search();
    assert.equal(result.progress.reused,1);
    assert.equal(result.sessions[0].total,1);
    fs.appendFileSync(file,msg('cache_unique extra'));
    assert.equal((await search()).sessions[0].total,2);
  });
  raw=fs.readFileSync(dest);
  raw[raw.length-1]^=1;
  fs.writeFileSync(dest,raw);
  await find(async search=>{
    const r=await search();
    assert.equal(r.progress.reused,0);
    assert.equal(r.sessions[0].total,2);
    save('data/projects.json',{projects:[],hidden:[id(17)]});
    assert.deepEqual((await search()).sessions,[]);
  });
  console.log('PASS encrypted search cache restart, append, invalidated entry, hidden sessions');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
