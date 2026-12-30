'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
async function run(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-prefs-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
  const {api,stop}=await require('./native-server-fixture.cjs')(dir,key);
  const post=patch=>api('ui-prefs',{method:'POST',body:JSON.stringify(patch),
    headers:{'x-token':key,'content-type':'application/json'}});
  const file=path.join(dir,'data/ui-prefs.json');
  try{
    assert.equal((await api('ui-prefs',{headers:{}})).status,401);
    assert.deepEqual((await (await api('ui-prefs')).json()).prefs,{});
    const patch={theme:'matrix',style:'sakuga',desktopLayout:{'ach-side-width':300,other:'bad'}};
    const first=await (await post(patch)).json();
    assert.deepEqual(first.prefs.desktopLayout,{'ach-side-width':'300'});
    const stamp=fs.statSync(file).mtimeMs;
    assert.deepEqual(await (await post(patch)).json(),first);
    assert.equal(fs.statSync(file).mtimeMs,stamp);
    const edits={motion:'soft',navEffect:'ink',dormantHours:4,neuralMode:'particle',
      alertCue:'important',vfx:'off',topRightApp:'app-2',dailyTokenBudget:12345};
    const updates=await Promise.all(Object.entries(edits).map(([k,v])=>post({[k]:v}).then(r=>r.json())));
    assert.equal(new Set(updates.map(x=>x.prefs.updatedAt)).size,updates.length);
    const out=await (await api('ui-prefs')).json();
    for(const [k,v] of Object.entries(edits))assert.equal(out.prefs[k],v);
    assert.equal(out.prefs.layoutSavedAt,first.prefs.layoutSavedAt);
    assert.equal((await post([])).status,400);
    fs.writeFileSync(file,'broken');
    assert.equal((await post({theme:'dark'})).status,503);
    assert.equal(fs.readFileSync(file,'utf8'),'broken');
    console.log('UI preference persistence, concurrency, unchanged layout and malformed data checks passed');
  }finally{
    await stop(true);
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
