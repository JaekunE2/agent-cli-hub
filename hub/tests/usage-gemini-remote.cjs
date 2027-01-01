'use strict';
const a=require('node:assert/strict');

module.exports=async(p,mock,use,filter,dir)=>{
  const active={id:'p-1',remote:true,name:'Hana',active:true,plan:'Google AI Pro',groups:[mock.group]};
  const standby={id:'p-2',remote:true,name:'Luna Long Account Name For Mobile',active:false,plan:'Google AI Plus',groups:[]};
  mock.usage=[{id:'p-3',provider:'Gemini',label:'Studio API',plan:'API',ok:true},
    {id:'p-1',provider:'Antigravity',label:'Hana',ok:true}];
  const loaded={ok:true,swapAvailable:true,swapAccounts:[active,standby],quota:mock.result.quota};
  mock.reply=()=>({...loaded,swapAccounts:[],swapRefreshing:true});
  mock.readOnly=true;
  await p.evaluate(()=>{window.HUB_RELAY=true;return refreshUsage(false)});
  await p.waitForFunction(()=>state.agySwapRefreshing&&agyPollTimer!==null);
  a.match(await p.innerText('.usage-stale'),/Antigravity · Gemini/);
  mock.reply=()=>loaded;
  await p.clock.fastForward(4600);
  await p.waitForFunction(()=>state.agySwapAccounts?.some(a=>a.remote));
  const summary=await p.$eval('#uFilter',el=>{
    const ctx=document.createElement('canvas').getContext('2d'),text=el.selectedOptions[0].text;
    ctx.font=getComputedStyle(el).font;
    return {text,fits:!el.clientWidth||ctx.measureText(text).width+36<=el.clientWidth};
  });
  a.match(summary.text,/Gemini API 1·AGY 2/);
  a.ok(summary.fits);
  mock.requests.length=0;
  const blocked=p.locator('#uAddAccount,#uAccounts,[data-usage-connect],[data-agy-limit],[data-agy-swap],#drwAgySwap,#drwAgyRef,[data-ben-connect]');
  for(const legacy of [false,true]){
    if(legacy){
      await use(p.locator('#uMore'));
      a.equal(await p.getByRole('menuitem',{name:/토큰|token/i}).count(),0);
      await use(p.getByRole('menuitem',{name:/기존 카드 전체 보기|Show all existing cards/i}));
    }
    a.equal(await p.locator('[data-ufilt=all] .seg-cnt').textContent(),'3');
    a.equal(await blocked.count(),0);
    await filter('gemini');
    a.match(await p.innerText('.usage-page'),/Studio API/);
    await filter('agy');
    for(const acc of [active,standby]){
      const card=p.locator('[data-usage-card="'+acc.id+'"]');
      const open=legacy?card.locator('.usage-open'):card;
      a.equal(await open.innerText(),acc.name);
      a.ok(await open.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await use(open);
      const text=await p.innerText('.drw-body');
      a.ok(text.includes(acc.name)&&text.includes(acc.plan));
      a.doesNotMatch(text,/undefined|Foreign quota|@/);
      if(acc.active)a.match(text,/71%/);else a.doesNotMatch(text,/%/);
      a.equal(await blocked.count(),0);
      await p.keyboard.press('Escape');
      await p.locator('.drw-panel').waitFor({state:'detached'});
    }
    await filter('all');
  }
  await use(p.locator('#uRefresh'));
  await p.waitForFunction(()=>!state.usageLoading&&!state.agyRefreshing);
  a.deepEqual(mock.requests,['GET /api/agy/quota']);
  await require('./usage-gemini-launch.cjs')(p,{active,standby},dir);
};
