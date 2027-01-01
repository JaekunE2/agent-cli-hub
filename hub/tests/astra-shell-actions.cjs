'use strict';
const a=require('node:assert/strict');
module.exports=async(p,mobile)=>{
  const key=k=>p.keyboard.press(k),l=s=>p.locator(s).first();
  const enter=s=>l(s).press('Enter');
  const focused=el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none';
  if(mobile)await p.tap('#btnMenu');
  else{
    await enter('#btnSideCollapse');
    await l('#btnSideReopen').waitFor();
    a.ok(await l('#btnSideReopen').evaluate(focused));
    await key('Enter');
    await p.waitForTimeout(320);
  }
  await enter('#brandHome');
  const pop=l('#srvStatusPop');
  await pop.waitFor();
  a.ok(await pop.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await key('Tab');await key('Escape');
  await pop.waitFor({state:'detached'});
  for(const s of ['[data-session-menu]','#btnSideMore']){
    await enter(s);
    await l('.more-menu').waitFor();
    const first=await p.evaluateHandle(()=>document.activeElement);
    await key('ArrowDown');
    a.ok(await p.evaluate(e=>document.activeElement!==e,first));
    await key('ArrowUp');await key('Escape');
    a.ok(await l(s).evaluate(focused));
  }
  const size=p.viewportSize();
  await enter('[data-session-menu]');
  await l('.more-menu').waitFor();
  await p.evaluate(()=>new Promise(done=>setTimeout(done,0)));
  await p.setViewportSize({...size,height:size.height-10});
  await l('.more-menu').waitFor({state:'hidden'});
  a.ok(await l('[data-session-menu]').evaluate(focused));
  await p.setViewportSize(size);
  for(const s of ['[data-apps-fold]','[data-sec-fold=projects]','[data-sec-fold=recent]']){
    for(const v of ['false','true']){
      await enter(s);
      await l(s+'[aria-expanded='+v+']').waitFor();
    }
  }
  await enter('#btnShortcuts');
  await enter('[data-sc-customize]');
  await l('.sc-modal').waitFor();
  await key('Escape');
  await l('.sc-modal').waitFor({state:'hidden'});
  const rows='.side-history .srow', star=l(rows+' [data-fav]');
  if(!mobile){
    const title=l(rows+' .srow-t');
    a.ok((await title.boundingBox()).width>145);
    await l(rows).hover();
    await star.hover();
    a.equal(await star.evaluate(el=>getComputedStyle(el).opacity),'1');
  }else a.ok((await star.boundingBox()).width>=40);
  await l(rows+' .srow-open').focus();
  for(let i=0;i<4&&!await star.evaluate(focused);i++)await key('Tab');
  a.ok(await star.evaluate(focused));
  let calls=0;
  p.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/favorites')calls++});
  for(const [i,k] of ['Enter','Space','click','click'].entries()){
    if(k==='click')await (mobile?star.tap():star.click());
    else await star.press(k);
    await p.waitForFunction(v=>document.querySelector('.side-history [data-fav]')?.getAttribute('aria-pressed')===v,String(!(i%2)));
    a.equal(calls,i+1);
    if(k!=='click')a.ok(await star.evaluate(focused));
    a.equal(await p.evaluate(()=>state.sel.kind),'home');
  }
  await require('./astra-shell-filters.cjs')(p,mobile);
  console.log('PASS actions');
};
