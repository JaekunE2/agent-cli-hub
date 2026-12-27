'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:360,height:756},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    await p.route('**/api/term/read?*',r=>r.fulfill({json:{ok:true,lines:[]}}));
    await p.route('**/api/chat-progress?*',r=>r.fulfill({json:{available:true,enabled:false}}));
    await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
    await p.locator('.smart-switch:visible').waitFor();
    await p.waitForTimeout(350);
    const c=await p.context().newCDPSession(p);
    const touch=(type,points=[])=>c.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const box=await p.locator('#bar').boundingBox();
    const x=Math.round(box.x+box.width*.42), y=Math.round(box.y+box.height/2);
    const pull=async()=>{
      await touch('touchStart',[{x,y}]);
      for(const dy of [25,60,95,125])await touch('touchMove',[{x,y:y+dy}]);
      const pill=p.locator('.ptr-pill.ready');
      await pill.waitFor();
      assert.equal(await pill.textContent(),'↻ 놓으면 세션 새로고침');
      await touch('touchEnd');
      await p.locator('.ptr-pill.complete').waitFor();
    };
    await p.evaluate(()=>{
      window.motions=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(f,o){
        if(o?.id==='session-refreshed')motions.push('pop');
        return animate.call(this,f,o);
      };
      const splash=SakugaFX.liquidBurst;
      SakugaFX.liquidBurst=(...a)=>{motions.push('splash');return splash(...a)};
    });
    for(const [level,expected] of [['vivid',['pop','splash']],['subtle',['pop']],['off',[]],['reduce',[]]]){
      await p.evaluate(level=>{
        motions.length=0;
        hubVfx.setLevel(level==='reduce'?'vivid':level);
      },level);
      if(level==='reduce')await p.emulateMedia({reducedMotion:'reduce'});
      await pull();
      assert.deepEqual(await p.evaluate(()=>motions),expected);
      await p.locator('.ptr-pill[aria-hidden=true]').waitFor({state:'attached'});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS mobile touch input and completion effects');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
