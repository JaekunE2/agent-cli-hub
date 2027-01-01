'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  for(const width of [360,1600]){
   const p=await b.newPage({serviceWorkers:'block',viewport:{width,height:780},hasTouch:width<500});
   p.setDefaultTimeout(5200);
   await p.route('**/*',r=>new URL(r.request().url()).origin===f.url?r.continue():r.abort());
   await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
   await p.addInitScript(t=>localStorage.setItem('ach-theme',t),width<500?'dark':'light');
   const term={id:'2',title:'Chat',agent:'codex',cwd:'D:/demo',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000001',exited:null};
   await p.route('**/api/overview',r=>r.fulfill({json:{terms:[term],live:[],consoles:[]}}));
   const messages=Array.from({length:30},(_,i)=>({role:i%2?'assistant':'user',text:'메시지 '+i+' 내용 확인 '.repeat(16)}));
   await p.route('**/api/transcript?*',r=>r.fulfill({json:{cwd:term.cwd,total:30,messages}}));
   await p.goto(f.url);
   await p.waitForFunction(()=>booted&&state.terms.length);
   await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
   const bar=p.locator('[data-chat-ux-topbar]');
   const pin=i=>p.locator('[data-pin-gi="'+i+'"]').evaluate(el=>el.click());
   const toggle=p.locator('[data-pin-gi="1"]');
   // Icon feedback writes transform-origin on the SVG after the button updates.
   const glyph=()=>toggle.evaluate(button=>{
    const copy=button.cloneNode(true),svg=copy.querySelector('svg[data-hub-icon]');
    svg.style.removeProperty('transform-origin');
    if(!svg.style.length)svg.removeAttribute('style');
    return copy.innerHTML;
   });
   const icon=await glyph();
   assert.match(icon,/data-hub-icon="pin"/);
   await pin(1);await pin(28);
   assert.match(await glyph(),/data-hub-icon="unpin"/);
   assert.equal(await toggle.getAttribute('aria-pressed'),'true');
   assert.equal(await toggle.getAttribute('aria-label'),'핀 해제');
   assert.match(await bar.innerText(),/1\/2/);
   assert.match(await bar.innerText(),/메시지 28/);
   const bounds=await bar.boundingBox(),scroll=await p.locator('.chat-scroll').boundingBox();
   assert(bounds.y+bounds.height<=scroll.y+1 && bounds.width<=width);
   assert(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth));
   if(process.env.HUB_PIN_SHOT)await bar.screenshot({path:process.env.HUB_PIN_SHOT+width+'.png'});
   await bar.locator('[data-pin-step="1"]').click();
   assert.match(await bar.innerText(),/메시지 1 내용/);
   await bar.locator('[data-pin-step="-1"]').click();
   await bar.locator('[data-pin-list]').press('ArrowRight');
   assert.match(await bar.innerText(),/메시지 1 내용/);
   await bar.locator('[data-pin-list]').press('ArrowLeft');
   assert.match(await bar.innerText(),/메시지 28/);
   const list=bar.locator('[data-pin-list]');
   if(width<500)await list.tap(); else await list.click();
   for(const key of ['data-pin-list','data-unpin','data-pin-clear']){
    const button=p.locator('['+key+']').first();
    assert.equal((await button.innerText()).trim(),'');
    assert.equal(await button.locator('svg').count(),1);
    assert(await button.getAttribute('aria-label'));
   }
   if(process.env.HUB_PIN_SHOT)await p.locator('.drw-panel').last().screenshot({path:process.env.HUB_PIN_SHOT+'list'+width+'.png'});
   await p.fill('[data-pin-search]','없는 메시지');
   assert(await p.locator('[data-pin-empty]').isVisible());
   await p.fill('[data-pin-search]','메시지 1 ');
   assert(await p.locator('[data-pin-empty]').isHidden());
   assert.equal(await p.locator('.chat-pin-row:visible').count(),1);
   await p.fill('[data-pin-search]','');
   await p.click('.chat-pin-row [data-unpin="28"]');
   await p.click('.chat-pin-row [data-pin-jump="1"]');
   assert.match(await bar.innerText(),/1\/1/);
   await p.waitForFunction(()=>document.querySelector('.msg[data-gi="1"]').getBoundingClientRect().top<innerHeight);
   await pin(1);
   assert(await bar.isHidden());
   assert.equal(await glyph(),icon);
   assert.equal(await toggle.getAttribute('aria-pressed'),'false');
   assert.equal(await toggle.getAttribute('aria-label'),'메시지 핀 고정');
   await pin(1);await pin(2);
   await p.click('[data-pin-list]');
   await p.click('[data-pin-clear]');
   await p.click('.hub-confirm [value=cancel]');
   assert.equal(await p.locator('.chat-pin-row:visible').count(),2);
   await p.click('[data-pin-clear]');
   await p.click('.hub-confirm [value=ok]');
   await bar.waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);
   console.log('PASS',width);
  }
 } finally {await b.close();await f.close()}
})();
