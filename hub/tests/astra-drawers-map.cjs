'use strict';
const a=require('node:assert/strict');
module.exports=async({p,l,hit,key,choose,data,touch,check})=>{
  const root=name=>p.waitForFunction(name=>document.querySelector('.fm-scan-root')?.textContent===name,name);
  const start=async()=>{
    if(!touch)return hit('[data-pv-side=floorplan]');
    await hit('[data-session-views]');
    await p.locator('.more-menu').getByText(/코드 구조|code structure|floorplan/i).first().tap();
  };
  await start();await root(data.other);
  await check(p,'floorplan');
  await hit('[data-fm-dir-chip][aria-pressed=false]');await root(data.cwd);
  await hit('#fmBackProjDir');await root(data.other);
  await hit('#fmPreviewMd');await l('#drwDlMd').waitFor();await key('Escape');
  await hit('#fmPickDir');await l('.fp-browser').waitFor();await key('Escape');
  await l('.fp-browser').waitFor({state:'hidden'});await root(data.other);
  for(const id of ['core','api','issue','all']){
    const chip=l('[data-fm-filt='+id+']');
    await chip.press('Enter');a.equal(await chip.getAttribute('aria-pressed'),'true');
  }
  await p.fill('#fmSearchIn','second.js');
  await p.waitForFunction(()=>document.querySelectorAll('.fm-wrap .m-row').length===1);
  await hit('.fm-wrap .m-row');await l('.drw-body').waitFor();await key('Escape');
  await l('[data-fm-sub=overview]').focus();await key('ArrowRight');await key('Enter');
  await l('#fmMapFit').waitFor();
  await hit('[data-fm-map-scope=all]');await hit('[data-fm-map-node]');
  await hit('#fmMapClearSel');
  for(const [k,v] of [['In','110%'],['Out','100%'],['Reset','100%']]){
    await hit('#fmMapZoom'+k);a.equal(await l('#fmMapZoomReset').innerText(),v);
  }
  await hit('#fmMapFit');await hit('[data-fm-sub=health]');
  await l('.fm-health').waitFor();
  await p.route('**/api/projects/floorplan?*',r=>r.fulfill({json:{error:'QA retry'}}),{times:1});
  await hit('#fmRescan');await hit('#fmRetry');await root(data.other);
  if(!touch){
    await hit('[data-pv-close]');
    await choose(data.a);await start();await root(data.cwd);
    a.equal(await p.locator('[data-fm-dir-chip]').count(),0);
    await hit('[data-pv-close]');
  }
  console.log('PASS Floorplan');
};
