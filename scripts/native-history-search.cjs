'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({get,id,msg,save,cwd})=>{
  const phrase='search_unique_919';
  const file=n=>'.codex/sessions/2026/12/01/rollout-test-'+id(n)+'.jsonl';
  const meta=JSON.stringify({type:'session_meta',payload:{source:'cli',cwd:'case-test'}})+'\n';
  for(let n=7;n<=14;n++)save(file(n),meta+msg(phrase+' item '+n,n===8?'user':'assistant'));
  const path=save(file(15),meta+msg(phrase+' latest','user'));
  const query='search?agent=codex&screens=0&batch=2&cwd=case-test&q='+phrase;
  const negative='search?agent=codex&screens=0&session='+id(15)+'&after=-1&q=no_match_yet';
  a.equal((await get(negative)).sessions.length,0);
  a.equal((await get(negative)).progress.reused,1);
  const cache=cwd+'/data/search-misses-v1.json';
  for(let i=0;i<50&&!fs.existsSync(cache);i++)await new Promise(r=>setTimeout(r,25));
  const raw=fs.readFileSync(cache,'utf8');
  a(!raw.includes('no_match_yet')&&!raw.includes(id(15))&&!raw.includes('case-test'));
  a.equal(JSON.parse(raw).keys[0].length,64);
  fs.appendFileSync(path,msg('no_match_yet','assistant'));
  a.equal((await get(negative)).sessions[0].total,1);
  const found=new Set();let cursor=0;
  for(let step=0;step<25;step++){
    const page=await get(query+'&cursor='+cursor);
    for(const s of page.sessions){found.add(s.sessionId);a.equal(s.cwd,'case-test')}
    if(page.ready){a.equal(page.progress.cursor,null);break}
    a(page.progress.cursor>=cursor);
    cursor=page.progress.cursor;
  }
  a.equal(found.size,9);a(!found.has(id(3)));
  let page=await get(query);
  const order=page.progress.order,seen=new Set();
  a.match(order,/^[0-9a-f]{64}$/);
  let removed;
  for(let step=0;step<25;step++){
    a.equal(page.progress.order,order);
    for(const s of page.sessions){
      a(!seen.has(s.sessionId));seen.add(s.sessionId);
    }
    if(page.ready)break;
    if(!removed&&seen.size){
      removed=[...found].find(k=>!seen.has(k));
      save('data/projects.json',{projects:[],hidden:[id(3),[...seen][0],removed]});
    }
    page=await get(query+'&cursor='+page.progress.cursor+'&order='+order);
  }
  a.equal(seen.size,8);a(!seen.has(removed));
  save('data/projects.json',{projects:[],hidden:[id(3)]});
  const expired=await get(query+'&cursor=100&order=expired');
  a(expired.progress.cursor<=2&&!expired.ready);
  const q=query+'&session='+id(15)+'&after=-1';
  const before=await get(q);
  a.equal(before.sessions[0].total,1);
  const next=msg(phrase+' new');
  fs.appendFileSync(path,next.slice(0,14));
  a.equal((await get(q)).sessions[0].total,1);
  fs.appendFileSync(path,next.slice(14));
  const after=await get(q);
  a.equal(after.sessions[0].total,2);
  a.equal((await get(q+'&role=user')).sessions[0].total,1);
  fs.writeFileSync(path,meta+msg('replacement'));
  a.deepEqual((await get(q)).sessions,[]);
  save('data/projects.json',{projects:[],hidden:[id(3),id(7)]});
  a.deepEqual((await get(query+'&session='+id(7)+'&after=-1')).sessions,[]);
  console.log('PASS resumed search, local scope, append, split line, role, truncation and hidden sessions');
};

