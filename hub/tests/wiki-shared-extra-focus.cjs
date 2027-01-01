'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async(p,parent,call,binding)=>{
  const q=s=>p.locator(s),search=q('[aria-label="위키 검색"]'),scope=q('[data-scope]');
  const write=(title,source)=>{
    const file=path.join(parent,'concepts',title+'.md');
    fs.writeFileSync(file,'---\ntitle: '+title+'\nsource: '+source+'\n---\n\n본문');
    if(title==='보완')fs.utimesSync(file,new Date(),new Date(Date.now()+60000));
  };
  write('배포','원문번호');
  write('보완','원문번호');
  await call('inspect',{parent,binding});
  await p.evaluate(()=>openSharedLibrary());
  await scope.selectOption('concepts');
  const rows=q('.mw-grid [data-results] button');
  const active=()=>rows.evaluateAll(els=>els.filter(b=>b.ariaCurrent==='page').map(b=>b.querySelector('small').textContent));
  const refresh=async(modify,manual=false)=>{
    let release;
    const gate=new Promise(done=>release=done);
    await p.route('**/api/shared-library',async r=>{await gate;await r.fallback()},{times:1});
    if(manual)await q('.drw-foot [data-refresh]').click();
    else await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await q('.drw-foot [data-refresh]:disabled').waitFor();
    try{await modify?.()}finally{release()}
    await q('.drw-foot [data-refresh]:enabled').waitFor();
    if(manual)return [await search.inputValue(),await rows.count(),await active()];
    a.equal(await search.inputValue(),'원문번호');
    a.equal(await scope.inputValue(),'concepts');
    return [await rows.count(),await active(),await q('[data-doc]>h2').allTextContents()];
  };
  await search.fill('배포');
  write('보완','원문번호-수정');
  const retained=await refresh(async()=>{
    await search.fill('원문번호');
    await q('[data-results] button[title="concepts/배포.md"]').click();
  });
  write('배포','변경됨');
  const fallback=await refresh();
  write('보완','검색 제외');
  const empty=await refresh();
  const reset=p.getByRole('button',{name:'검색 초기화'});
  const hasReset=await reset.isVisible();
  if(hasReset){
    await reset.press('Enter');
    a.equal(await search.inputValue()+await scope.inputValue(),'');
    a.equal(await rows.count(),2);
    a.equal((await active()).length,1);
  }
  a.equal(await p.getByRole('button',{name:'새 문서'}).count(),0);
  const manual=await refresh(()=>search.fill('보완'),true);
  await p.keyboard.press('Escape');
  await call('bind',{parent:null,binding:(await call()).binding});
  return {retained,fallback,empty,hasReset,manual};
};
