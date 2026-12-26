'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:360,height:790},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(6000);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    await p.route('**/api/term/read?*',r=>r.fulfill({json:{ok:true,lines:[]}}));
    let percent=35;
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/chat-progress?*',r=>{
      const key=new URL(r.request().url()).searchParams.get('termId');
      const value=key==='2'?percent:80;
      const at=Date.now()-100000;
      return r.fulfill({json:{available:true,key,enabled:true,currentId:key,updatedAt:Date.now(),
        recent:[{requestId:key,percent:value,status:'running',startedAt:at,
          history:[{percent:value,at,message:'session '+key}]}]}});
    });
    const selectTerm=async(id,n)=>{
      await p.evaluate(id=>select({kind:'term',id},'chat',true),id);
      await p.locator('.smart-meter[aria-valuenow="'+n+'"]').waitFor();
    };
    await selectTerm('2',35);
    await p.tap('.chat-progress-host > button');
    await selectTerm('1',80);
    await selectTerm('2',35);
    await p.locator('.smart-log').getByText('session 2').waitFor();
    const pull=(target,end='touchend',y=130)=>p.evaluate(([sel,end,y])=>{
      const el=document.querySelector(sel);
      const emit=(type,clientY)=>el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:clientY?
        [new Touch({identifier:1,target:el,clientX:44,clientY})]:[]}));
      emit('touchstart',8);
      emit('touchmove',y);
      const ready=document.querySelector('.ptr-pill')?.style.opacity==='1';
      emit(end,0);
      return ready;
    },[target,end,y]);
    assert.equal(await pull('.smart-steps li'),false);
    assert.equal(await pull('.smart-log'),false);
    assert.equal(await pull('.smart-activity'),false);
    assert.equal(await pull('#bar','touchend',12),false);
    assert.equal(await pull('#bar','touchcancel'),true);
    assert.equal(await p.locator('.ptr-pill').evaluate(el=>el.style.opacity),'0');
    await p.evaluate(()=>{
      window.splashes=0;
      const burst=SakugaFX.liquidBurst;
      SakugaFX.liquidBurst=(...args)=>{splashes++;return burst(...args);};
    });
    percent=74;
    assert.equal(await pull('#bar'),true);
    await p.locator('.smart-meter[aria-valuenow="74"]').waitFor();
    await p.getByText('세션 새로고침 완료',{exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>splashes),1);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile SMART history, switch, cancel, release, fresh progress');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
