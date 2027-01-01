'use strict';
const a=require('node:assert/strict');
const layout=require('./preview-many-layout.cjs');
process.env.ACH_LANG='ko';
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';

require('./phase-fixture.cjs')(()=>{},ctx=>require('./preview-many-pty.cjs')(ctx,async ids=>{
  for(const width of [390,1280]){
    const desktop=width===1280,sockets=[];
    const p=await ctx.open(width,page=>page.on('websocket',ws=>{
      const q=new URL(ws.url()).searchParams;
      if(q.get('preview')==='1')sockets.push({id:q.get('id'),text:q.get('text')==='1',ws});
    }),!desktop);
    p.setDefaultTimeout(12000);
    const resize=(width,height=830)=>p.setViewportSize({width,height});
    await resize(width);
    await p.waitForFunction(()=>state.terms.length===40);
    await p.evaluate(()=>{state.termsView='cards';select({kind:'terms'})});
    const cards=p.locator('#termsBody .card[data-term]');
    const {visible,stopped}=require('./preview-many-visible.cjs')(p,sockets);
    const first=await visible(desktop);
    const height=await layout(p,desktop);
    a.deepEqual(await cards.evaluateAll(xs=>xs.map(x=>x.dataset.term).sort()),[...ids].sort());
    const last=await cards.last().getAttribute('data-term');
    a(!first.includes(last));
    await cards.last().evaluate(el=>el.scrollIntoView({block:'end',behavior:'smooth'}));
    const bottom=await visible(desktop,last);
    a.equal(await layout(p,desktop),height);
    if(!desktop)a(sockets.length<20);
    const hide=value=>p.evaluate(hidden=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
      document.dispatchEvent(new Event('visibilitychange'));
    },value);
    await hide(true);
    await stopped();
    await hide(false);
    a.deepEqual(await visible(desktop,last),bottom);
    if(!bottom.includes('1')){
      await p.locator('#termsBody [data-term="1"]').scrollIntoViewIfNeeded();
      await visible(desktop,'1');
    }
    await resize(desktop?390:1280);
    await visible(!desktop);
    await layout(p,!desktop);
    await resize(width);
    await visible(desktop);
    const full=await p.locator('#view').evaluate(el=>el.scrollHeight+innerHeight-el.clientHeight+60);
    await resize(width,full);
    a.deepEqual(await visible(desktop,'',40),[...ids].sort());
    await layout(p,desktop);
    await resize(width);
    await visible(desktop);
    await p.locator('#view').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
    await visible(desktop,await cards.first().getAttribute('data-term'));
    await require('./preview-many-focus.cjs')(p,desktop);
    const list=p.locator('[data-tview-mode="list"]');
    if(desktop)await list.press('Enter');else await list.tap();
    await stopped();
    console.log('PASS',width,height,'px, first/bottom',first.length,bottom.length,'all 40, focus, sockets closed',sockets.length);
  }
})).catch(e=>{console.error(e.message.split('?')[0].slice(0,420),e.stack?.match(/preview-many-[\w-]+\.cjs:\d+/g));process.exitCode=1});
