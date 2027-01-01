'use strict';
const a=require('node:assert/strict');
module.exports=async({p,l,hit,key,touch})=>{
  await p.evaluate(()=>select({kind:'home'}));await l('#homeLists').waitFor();
  const side=async()=>{
    if(touch&&!await p.evaluate(()=>document.body.classList.contains('drawer')))await hit('#btnMenu');
  };
  const close=async(s,t)=>{
    await hit(s);await l(t).waitFor();await key('Escape');await l(t).waitFor({state:'hidden'});
  };
  await close('#view [data-hide-record]','.hub-confirm');
  await close('[data-hgrp-manage]','dialog.pj-dialog');
  await close('[data-hgrp-add-res]','#grpResForm');
  for(const [s,t] of [
    ['[data-key=cmdk]','#cmdkIn'],['[data-key=file-search]','#cmdkIn'],
    ['#btnEventInbox','#hubEventInboxHost'],['[data-side-app-edit]','#sideAppNameIn'],
    ['[data-side-new-project]','#projectCwd'],['#side [data-hopen-new]','.nt-launch'],
    ['[data-sgrp-new]','.nt-launch'],['[data-sgrp-note]','.wiki-layout'],
    ['[data-open-archive]','.drw-body']
  ]){await side();await close(s,t)}
  await side();
  if(!touch){
    await close('#btnPhone','[data-remote-share]');
    const size=l('#sideResize');
    for(const [k,v] of [['Home',248],['ArrowRight',268],['End',380],['ArrowLeft',360],['Home',248]]){
      await size.press(k);a.equal(await size.getAttribute('aria-valuenow'),String(v));
    }
    const row=l('.side-history .srow-open');
    await row.scrollIntoViewIfNeeded();
    const before=await row.boundingBox();
    await p.mouse.move(before.x+before.width/2,before.y+before.height/2);
    const after=await row.boundingBox();
    a.ok(before.x+before.width/2<after.x+after.width);
    await close('.side-history [data-side-group]','.more-menu');
    await close('.side-history [data-hide-record]','.hub-confirm');
  }else{
    await hit('[data-side-actions]');
    await p.locator('.more-menu [role=menuitem]:visible').last().tap();
    await l('.hub-confirm').waitFor();await key('Escape');
  }
  a.equal(await p.evaluate(()=>state.sel.kind),'home');
  console.log('PASS home, sidebar, cancel');
};
