'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

async function check(page,url,width,theme){
  const errors=[];
  await require('./ui-catalog/activate-guard.cjs')(page,errors,url,theme);
  if(width<500)await page.locator('#btnMenu').click();
  const chips=page.locator('#side [data-app-drag]');
  await chips.nth(1).scrollIntoViewIfNeeded();
  const order=()=>chips.evaluateAll(els=>els.map(e=>e.dataset.key));
  const before=await order();
  assert.equal(before.length,2);
  for(const end of ['pointercancel','Escape','blur','outside','other']){
    const result=await page.evaluate(require('./sidebar-app-cancel.cjs'),end);
    assert.deepEqual(result,{marked:true,clean:true,unchanged:true},end);
    assert.deepEqual(await order(),before,end);
  }
  const [a,b]=await Promise.all([chips.first().boundingBox(),chips.nth(1).boundingBox()]);
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await page.mouse.down();
  await page.mouse.move(b.x+b.width/2,b.y+b.height*.75,{steps:6});
  await page.mouse.up();
  assert.deepEqual(await order(),before.slice().reverse());
  await page.evaluate(()=>HubSidebarApps.refresh());
  assert.deepEqual(await order(),before.slice().reverse());
  assert.equal(await page.locator('.side-drag-ghost,.is-side-dragging,.drop-after,.drop-before').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
}
(async()=>{
  const fixture=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const width of [1280,390])for(const theme of ['light','dark','black','neural','matrix']){
      const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,isMobile:width===390});
      try{await check(page,fixture.url,width,theme)}
      finally{await page.close()}
      console.log('PASS sidebar app drag',width,theme);
    }
  }finally{await browser.close();await fixture.close()}
})().catch(e=>{console.error(e.name,e.message.split('\n')[0],e.actual,e.stack.match(/[\w-]+\.cjs:\d+/g));process.exitCode=1});
