'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const scenario=require('./phase-fixture.cjs');
async function test({open,post,server,dir,data},width){
  const {cwd,a:sid,b}=data,other=path.join(data.other,path.basename(cwd));
  fs.mkdirSync(other);
  const root=path.join(dir,'.agent-cli-hub','Project Memory');
  const api=async(action,body={},code=200)=>{
    const r=await post('project-memory',{action,cwd,...body});
    a.equal(r.status,code);
    return r.json();
  };
  a.equal((await api('location')).root,root);
  const summary=async()=>(await (await server.api('project-memory')).json()).notes;
  const keep=await api('save',{sessionId:b,text:'다른 세션 보존'});
  const foreign=await api('save',{cwd:other,sessionId:sid,text:'외부 폴더 보존'});
  a.equal(await summary(),2);
  const isTouch=width===390;
  const actions=[],terms=[];
  const p=await open(width,async p=>{
    await p.route('**/api/term/{new,send}',r=>{
      terms.push(r.request().method());return r.abort();
    });
    p.on('request',r=>{
      if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/project-memory')actions.push(r.postDataJSON());
    });
  },isTouch);
  const use=el=>isTouch?el.tap():el.press('Enter');
  const panel=p.locator('.drw-panel').filter({has:p.locator('[data-notes]')});
  const q=sel=>panel.locator(sel);
  const fit=async()=>a.ok(await panel.evaluate(el=>document.documentElement.scrollWidth<=innerWidth+1&&
    [...el.querySelectorAll('.drw-body,[data-notes]')].every(e=>e.scrollWidth<=e.clientWidth+1)));
  const ctx={a,p,q,use,fit,panel,cwd,sid,b,other,api,root,actions,summary,keep,foreign,width};
  await require('./project-memory-parity-save.cjs')(ctx);
  await require('./project-memory-parity-remove.cjs')(ctx);
  await require('./project-memory-parity-reopen.cjs')(ctx);
  await require('./project-memory-parity-draft.cjs')(ctx);
  a.deepEqual(terms,[]);
  a.deepEqual((await (await server.api('overview')).json()).terms,[]);
  console.log('PASS memory',width,'save, cancel, trash, preserved draft, reload and sibling isolation');
}
(async()=>{
  for(const width of [1280,390])await scenario(require('./memory-fixture.cjs'),ctx=>test(ctx,width));
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
