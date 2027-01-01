'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const session='00000000-1111-2222-3333-000000000028';
function seed(dir){
  require('./phase-office-assets.cjs')(dir,'convert');
  const cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);
  const history=path.join(dir,'.codex/sessions/2026/12/01');
  fs.mkdirSync(history,{recursive:true});
  const meta={type:'session_meta',payload:{source:'cli',cwd}};
  const req={type:'response_item',timestamp:new Date().toISOString(),payload:{
    type:'message',role:'user',content:[{type:'input_text',text:'Converter fixture'}]
  }};
  fs.writeFileSync(path.join(history,'rollout-test-'+session+'.jsonl'),JSON.stringify(meta)+'\n'+JSON.stringify(req)+'\n');
  return cwd;
}
async function test({open,server,post,data:cwd}){
  const list=async()=>(await(await server.api('artifacts?session='+session)).json()).items;
  a.equal((await list()).length,0);
  a.equal((await server.api('artifacts/converted?session='+session+'&name=forbidden&ext=txt',{method:'POST',body:'ok'})).status,403);
  for(const width of [1280,390]){
    const p=await open(width,page=>page.addInitScript(()=>{if(top===window)localStorage.setItem('hub.side.allApps','1')}));
    await p.waitForFunction(id=>state.recent?.some(r=>r.sessionId===id),session);
    if(width===1280){
      const nav=p.locator('[data-side-app-chip][data-key="convert"]').first();
      await nav.evaluate(el=>el.click());
    }else await p.evaluate(()=>select({kind:'convert'}));
    const expect=async ext=>{
      const item=(await list()).find(r=>r.name.startsWith('demo'+width+'-')&&r.ext===ext);
      a.ok(item,ext);
      a.equal(item.source,'pinned');
      a.equal(path.dirname(item.path),cwd);
      return fs.readFileSync(item.path);
    };
    await require('./converter-phase-drop.cjs')({p,session,width,expect});
    a.equal((await list()).length,width===1280?5:10);
    console.log('PASS',width,'drop, CSV, document, ZIP, image, context menu, session outputs');
  }
  await require('./converter-phase-safety.cjs')({post,server,cwd,session,list});
}
require('./phase-fixture.cjs')(seed,test).catch(e=>{console.error(e);process.exitCode=1});
