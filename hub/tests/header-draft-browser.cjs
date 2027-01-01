'use strict';
const a=require('node:assert/strict');
const bounds=require('./header-bounds.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,read,meta})=>{
  await meta({title:'긴 프로젝트 이름과 함께 작업 중인 세션 '.repeat(5)});
  for(const width of [1280,390]){
    const page=await open(width),l=s=>page.locator(s),key=k=>page.keyboard.press(k);
    await page.emulateMedia({reducedMotion:'reduce'});
    await show(page,'chat');
    const draft=l('#view [data-chat-prompt]');
    await draft.fill('유지할 한글\n초안');
    const sizes=width===1280?[768,800,1024,1280,1440,1920]:[360,375,390,412,600,760];
    for(const w of sizes){
      await page.setViewportSize({width:w,height:840});
      await page.waitForTimeout(260);
      a.deepEqual(await page.evaluate(bounds),[],String(w));
    }
    await page.setViewportSize({width,height:840});
    if(width===390){
      await l('#btnMenu').focus();await key('Enter');
      await page.waitForFunction(()=>!document.body.classList.contains('drawer-entering'));
    }
    const trigger=l('#brandHome'), pop=l('#srvStatusPop');
    await trigger.focus();await key('Enter');await pop.waitFor();
    a.doesNotMatch(await pop.innerText(),/Antigravity 쿼터|실행 환경 · Hub|계정 전환/);
    a.equal(await pop.locator('.srv-detail > .srv-row').count()>=3,true);
    a.equal(await pop.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth),true);
    await key('ArrowDown');await key('Tab');await key('Escape');
    await pop.waitFor({state:'detached'});
    a.ok(await trigger.evaluate(b=>document.activeElement===b));
    if(width===390){
      await key('Escape');
      a.equal(await l('#sidebar').evaluate(e=>e.inert),true);
    }
    else{
      await l('#btnSideCollapse').click();
      await page.waitForTimeout(350);
      a.deepEqual(await page.evaluate(bounds),[]);
      a.equal(await page.evaluate(()=>document.activeElement.id),'btnSideReopen');
      await page.setViewportSize({width:390,height:844});
      await l('#btnMenu').waitFor();
      await page.waitForTimeout(250);
      a.deepEqual(await page.evaluate(bounds),[]);
      await page.setViewportSize({width,height:840});
      await l('#btnSideReopen').click();
    }
    a.equal(await draft.inputValue(),'유지할 한글\n초안');
    a.equal(read('keys'),'');
    console.log('PASS header bounds, popover, focus, draft',sizes.join(','));
    await page.evaluate(()=>select({kind:'home'}));
  }
}).catch(e=>{console.error(e);process.exitCode=1});
