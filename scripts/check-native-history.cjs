'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const cwd=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'history-'));
const key=require('node:crypto').randomUUID();
async function run(){
  fs.writeFileSync(cwd+'/.token',key);
  const goalOnly=process.argv.includes('--goal-only');
  const {id,save,msg,cli}=require('./native-history-data.cjs')(cwd,goalOnly);
  const h=await require('./native-server-fixture.cjs')(cwd,key,null,null,true);
  try{
    if(process.argv.includes('--smart-agents'))return await require('./native-smart-agents.cjs')({h,key,cwd,id});
    if(goalOnly)return await require('./check-native-goal.cjs')(h,key,cli,id(1));
    const get=async(path,status=200)=>{
      const res=await h.api(path);
      assert.equal(res.status,status,path);
      return res.json();
    };
    if(process.argv.includes('--events-only'))return await require('./native-history-events.cjs')({h,get,id,msg,cli,cwd});
    if(process.argv.includes('--links-only')){
      const ctx={get,id,msg,save,cwd,h};
      await require('./native-artifact-links.cjs')(ctx);
      return await require('./native-artifact-outputs.cjs')(ctx);
    }
    if(process.argv.includes('--search-only'))return await require('./native-history-search.cjs')({get,id,msg,save,cwd});
    if(process.argv.includes('--work-only'))return await require('./native-history-work.cjs')({get,cli,cwd,id,msg,h,key});
    await require('./native-history-sidebar.cjs')({cli,msg,id,save,get});
    const base='transcript?id='+id(1);
    assert.equal((await h.api(base,{headers:{}})).status,401);
    await get('transcript?id=..%2F..%2F.env',400);
    await get('transcript?id='+id(3),404);
    const list=(await get('recent?branches=1')).sessions;
    assert.deepEqual(list.map(r=>r.sessionId).sort(),[id(1),id(5),id(6)]);
    assert.equal(list.find(r=>r.sessionId===id(1)).branch.parentSessionId,id(5));
    assert.equal((await get('recent?auto=1&agent=codex')).sessions.length,2);
    const read=async n=>(await get('transcript?id='+id(n))).messages.map(r=>r.text);
    assert.deepEqual(await read(5),['hello','world']);
    assert.equal(list.find(r=>r.sessionId===id(5)).title,'지정한 제목');
    assert.equal((await get('transcript?id='+id(5))).title,'지정한 제목');
    const lists=await Promise.all([1,2,3].map(()=>get('recent?fresh=1&agent=claude')));
    for(const r of lists){
      assert.equal(r.sessions[0].title,'지정한 제목');
      assert.equal(r.sessions[0].firstPrompt,'hello');
      assert.ok(!JSON.stringify(r).includes('projects/demo'));
    }
    assert.deepEqual(await read(6),['question','answer']);
    const path=base+'&limit=40&resume=1&rows=init';
    const a=await get(path);
    assert.equal(a.total,182);
    assert.equal(a.base,142);
    assert.equal(a.title,'제목');
    assert.equal(a.readingPage.messages[0].text,'작업 요청');
    assert.equal(a.readingPage.messages[1].text,'⚙ check');
    assert(!JSON.stringify(a.messages).includes('private'));
    assert((await get(path+'&ifTag='+a.etag)).unchanged);
    const next=msg('끝');
    fs.appendFileSync(cli,next.slice(0,30));
    assert.equal((await get(base)).total,182);
    fs.appendFileSync(cli,next.slice(30));
    const b=await get(base+'&limit=40&resume=1&rows='+a.rowRevision+'&ifTag='+a.etag);
    assert.equal(b.rowBase,a.rowRevision);
    assert.equal(b.messages[0],1);
    assert.equal(b.messages.at(-1).text,'끝');
    assert.equal(b.total,183);
    save('.branches.json',{titles:{[id(1)]:'바뀐 제목'},msgEdits:{[id(1)]:{182:{text:'수정'}}}});
    const edited=await get(base+'&ifTag='+b.etag);
    assert.equal(edited.messages.at(-1).text,'수정');
    assert.equal(edited.title,'바뀐 제목');
    fs.writeFileSync(cli,msg('replaced','user'));
    assert.deepEqual(await read(1),['replaced']);
    await require('./native-history-load.cjs')({cli,msg,id},get);
    await require('./native-history-smart.cjs')(h,key,{cli,id});
    await require('./check-native-goal.cjs')(h,key,cli,id(1));
    const folder='.codex/sessions/2026/12/01/rollout-test-';
    const ask=(text,date)=>msg(text,'user').replace('2026-12-01',date);
    const stamp=new Date('2026-12-01T00:00:00Z');
    fs.utimesSync(cli,stamp,stamp);
    save(folder+id(91)+'.jsonl',ask('first','2026-11-29')+ask('recent','2026-12-03'));
    const older=save(folder+id(92)+'.jsonl',ask('old','2026-12-02')+msg('later output'));
    fs.utimesSync(older,new Date(),new Date(Date.now()+2000));
    const top=async()=> (await get('recent?agent=codex&fresh=1&n=1')).sessions[0];
    const chosen=await top();
    assert.equal(chosen.sessionId,id(91));
    assert.equal(chosen.lastUserAt,Date.parse('2026-12-03T10:00:00Z'));
    fs.appendFileSync(older,ask('new question','2026-12-04'));
    assert.equal((await top()).sessionId,id(92));
    console.log('PASS last user activity sort independent of later tool output');
    save('data/projects.json','{');
    await get(base,404);
    await get('recent',503);
    console.log('PASS native CLI history, visibility, paging, edits, partial append, row deltas and truncation');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
