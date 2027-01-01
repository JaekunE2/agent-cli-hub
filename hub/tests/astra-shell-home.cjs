'use strict';
const a=require('node:assert/strict');
module.exports=async(p,mobile)=>{
  const l=s=>p.locator(s).first(),key=k=>p.keyboard.press(k);
  const go=async(s,kind)=>{
    await (mobile?l(s).tap():l(s).press('Enter'));
    await p.waitForFunction(k=>state.sel.kind===k,kind);
    if(mobile)await p.tap('#btnMenu');
    await l('#side [data-key=home]').click();
    await l('#homeLists').waitFor();
  };
  for(const name of ['usage','calendar','gpu','terms-recent','schedules','apps']){
    await go('#view button[data-hnav="'+name+'"]',name==='terms-recent'?'terms':name);
  }
  let release;
  const held=new Promise(done=>{release=done});
  await p.route('**/api/term/new',async r=>{
    await held;
    await r.fulfill({json:{error:'QA resume error'}});
  });
  const resume=l('[data-hresume]');
  await resume.click();
  try{await l('[data-hresume]:disabled').waitFor()}finally{release()}
  await p.getByText('QA resume error').first().waitFor();
  a.ok(await resume.isEnabled());
  a.equal(await p.evaluate(()=>state.sel.kind),'home');
  await go('#homeLists [data-hrecent] .m-row-t','recent');
  if(mobile)await p.tap('#btnMenu');
  await go('#side .side-history .srow-open','recent');
  for(const kind of ['calendar','apps','projects','system']){
    if(mobile)await p.tap('#btnMenu');
    await go('#side [data-key='+kind+']',kind==='system'?await p.evaluate(()=>state.sysTab):kind);
  }
  for(const s of ['.h-hero [data-hopen-new]',mobile?'#mBtnNew':'#btnSideNew']){
    await l(s).press('Enter');
    await l('.nt-launch').waitFor();
    await key('Escape');
    await l('.nt-launch').waitFor({state:'hidden'});
  }
  await p.evaluate(()=>{
    homeObserver.disconnect();
    window.paint=(n,error=false)=>{
      state.homeSchedules=Array.from({length:n},(_,i)=>({name:'QA'.repeat(90),id:'id'+i,state:'paused'}));
      state.homeSchedulesError=error;
      updateHomeWidget('homeLists',homeListsHTML());
    };
  });
  const list=l('[data-home-scroll=schedules]');
  for(const n of [0,1,50]){
    await p.evaluate(n=>paint(n),n);
    a.ok(await list.evaluate((el,n)=>{
      const b=el.getBoundingClientRect(),h=el.previousElementSibling.getBoundingClientRect();
      return h.bottom<=b.top+1&&h.height>30&&b.height<=320&&el.scrollWidth<=el.clientWidth&&
        (n<50||el.scrollHeight>el.clientHeight);
    },n));
  }
  await p.evaluate(()=>paint(0,true));
  a.ok((await list.locator('.empty').textContent()).trim());
  console.log('PASS home targets, launch, error, 0/1/50 schedules');
};
