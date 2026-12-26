'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./terminal-viewer-fixture');

(async()=>{
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const mode of ['slow','reject','close','chat','session','queued','failed','rebind']){
   const f=await fixture(mode),errors=[];
   const {t,wire,slow,dock,hub}=f;
   const mobile=mode!=='slow'&&mode!=='failed';
   const p=await browser.newPage({viewport:{width:mobile?390:1280,height:840},isMobile:mobile});
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(6000);
   const wait=async check=>{
    for(let i=0;i<100&&!check();i++)await p.waitForTimeout(30);
    assert.ok(check(),mode);
   };
   try{
    await p.goto(f.app.url+'/?open=t:2&tab=screen');
    await p.locator('.xterm-rows').filter({hasText:'ready'}).waitFor();
    const raw=p.locator('.xterm-helper-textarea'),draft=p.locator('#tin');
    if(!await draft.isVisible())await p.click('#tDockToggle');
    await raw.press('a');
    await wait(()=>hub.terminalRequestCount()===1);
    await draft.fill('draft');await draft.press('Enter');
    await raw.press('Enter');
    const ws=[...t.clients][0];
    if(mode==='session'){
     await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
     await p.getByText('화면 전환으로 대기 중이던 터미널 입력을 취소했습니다.',{exact:true}).first().waitFor();
    }
    if(mode==='chat'){
     await p.locator('#bar [data-dock-toggle=chat]').click();
     await wait(()=>ws.hiddenTermViewer);
    }
    if(mode==='close')ws.close();
    if(['session','close'].includes(mode))await wait(()=>!t.clients.has(ws));
    if(mode==='slow')await p.getByText('이전 입력 접수 확인 중',{exact:true}).waitFor();
    assert.deepEqual(wire,[]);
    slow.resolve();
    const sent=!['reject','close','session'].includes(mode);
    if(sent)await wait(()=>wire.includes('draft'));
    await wait(()=>!hub.terminalRequestCount());
    if(mode==='rebind')t.meta.sessionId='replaced';
    if(mode==='session')await p.evaluate(()=>select({kind:'term',id:'2'},'screen'));
    dock.resolve();
    if(mode==='queued')await p.getByText('메시지가 대기열에 있어 뒤따른 키 입력은 보내지 않았습니다.',{exact:true}).first().waitFor();
    const enter=['slow','chat'].includes(mode);
    if(enter)await wait(()=>wire.includes('\r'));
    await p.waitForTimeout(160);
    assert.deepEqual(wire,[...mode==='reject'?[]:['a'],...sent?['draft']:[],...enter?['\r']:[]],mode);
    assert.equal(await draft.inputValue(),sent&&mode!=='failed'?'':'draft',mode);
    assert.deepEqual(errors,[]);
    console.log('PASS mixed terminal input',mode);
   }finally{await p.close();await f.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
