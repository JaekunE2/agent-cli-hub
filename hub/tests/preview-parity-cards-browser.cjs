'use strict';
const a=require('node:assert/strict');
process.env.ACH_LANG='ko';
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';

require('./terminal-phase-fixture.cjs')('codex',async({open,term,until,write,read})=>{
  const sockets=[],frames=[];
  const p=await open(390,page=>page.on('websocket',ws=>{
    const params=new URL(ws.url()).searchParams;
    if(params.get('preview')!=='1'||params.get('id')!==term.id)return;
    sockets.push(ws);
    ws.on('framereceived',e=>frames.push(JSON.parse(e.payload).type));
  }));
  await p.waitForFunction(id=>state.terms.some(t=>t.id===id),term.id);
  await p.evaluate(()=>{state.termsView='cards';select({kind:'terms'})});
  const active=async desktop=>{
    await p.waitForFunction(({id,desktop})=>minis.length===1&&minis[0].id===id&&
      minis[0].ws?.readyState===1&&!!minis[0].term?.element?.isConnected===desktop,{id:term.id,desktop});
    a.equal(await p.locator('#termsBody .xterm').count(),desktop?1:0);
  };
  const stopped=async()=>{
    await p.waitForFunction(()=>!minis.length);
    await until(()=>sockets.length&&sockets.every(s=>s.isClosed()));
  };
  await active(false);
  await require('./preview-parity-output.cjs')({p,write,frames});
  // One isolated PTY suffices to test intersection, without starting a bank of processes.
  const card=p.locator('#termsBody .card[data-term]');
  await p.locator('#view').evaluate(view=>{
    const spacer=document.createElement('div');
    spacer.style.cssText='min-height:200vh;flex:none';
    view.append(spacer);
    view.scrollTop=view.scrollHeight;
  });
  await stopped();
  await card.scrollIntoViewIfNeeded();
  await active(false);
  const hide=hidden=>p.evaluate(value=>{
    Object.defineProperty(document,'hidden',{configurable:true,value});
    document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  await hide(true);
  await stopped();
  await hide(false);
  await active(false);
  await p.setViewportSize({width:1280,height:850});
  await active(true);
  await p.setViewportSize({width:390,height:850});
  await active(false);
  await p.locator('[data-tview-mode="list"]').click();
  await stopped();
  a.equal(await p.evaluate(()=>themedTerminals.size),0);
  a.equal(read('keys'),'');
  console.log('PASS native PTY card, offscreen, visibility, 390/1280/390 and list, sockets',sockets.length);
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/preview-parity-[\w-]+\.cjs:\d+/g));process.exitCode=1});
