'use strict';
const a=require('node:assert/strict');
const contrast=require('./theme-contrast.cjs');
module.exports=async(p,label)=>{
  const width=p.viewportSize().width, ratios=[];
  for(const theme of ['light','dark','black','neural','matrix']){
    await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
    await p.evaluate(()=>document.fonts.ready);
    await p.waitForTimeout(200);
    const png=await p.screenshot({animations:'disabled',
      style:'*{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}'});
    const r=await p.evaluate(contrast,png.toString('base64'));
    a.ok(r.count>8);a.deepEqual(r.fail,[]);a.equal(r.overflow,0);
    ratios.push(r.min);
    const bad=await p.evaluate(()=>{
      const selectors='.drw-body,.pg-wrap,[data-git-panel],.pg-card,.pg-top,.pg-ref,.fm-wrap,.fm-context,.pj-flow-bar,[data-fm-dir-chip]';
      return [...document.querySelectorAll(selectors)].filter(e=>e.clientWidth&&
        (e.scrollWidth>e.clientWidth+1||e.hasAttribute('data-fm-dir-chip')&&e.scrollHeight>e.clientHeight+1)).map(e=>e.className);
    });
    a.deepEqual(bad,[]);
    if(process.env.HUB_THEME_SHOTS==='1')await p.screenshot({path:'dist/qa/astra-shell/'+[process.env.ACH_LANG,width,theme,label].join('-')+'.png'});
  }
  console.log('PASS contrast',width,label,ratios.join(' '));
};
