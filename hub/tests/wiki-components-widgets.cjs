'use strict';
module.exports=async({p,get,press,check,dismiss},area,stage)=>{
  const test=(ok,label)=>check(ok,stage+' '+label);
  const widget=name=>area.locator('[data-kind='+name+']');
  const toggle=widget('토글');
  for(const open of [true,false]){
    await press(toggle.locator('summary'));
    test(await toggle.evaluate(el=>el.open)===open,'toggle '+open);
  }
  const tabs=widget('탭');
  for(const i of [1,0]){
    const b=tabs.locator('button').nth(i);
    await press(b);
    test(await b.getAttribute('aria-pressed')==='true'&&await tabs.locator('p').innerText()===['적용','점검 완료'][i],'tab '+i);
  }
  test(await widget('단').locator('div').count()===2,'columns');
  test(await widget('수식').locator('msup').count()===3,'formula');
  test(await widget('차트').locator('meter').evaluateAll(ms=>ms.map(m=>m.value).join(',')==='30,70'),'chart');
  test((await widget('안내').textContent()).includes('검증이 끝나면'),'callout');
  test((await widget('카드').textContent()).includes('후속 단계'),'card');
  const fold=area.locator('[data-fold-code]'),pre=area.locator('.codeblk pre');
  for(const expanded of [false,true]){
    await press(fold);
    test(await pre.isVisible()===expanded&&await fold.getAttribute('aria-expanded')===String(expanded),'code fold');
  }
  await press(area.locator('[data-copy-code]'));
  test(await p.evaluate(()=>window.testCopy)===await pre.textContent(),'local copy');
  await dismiss('복사됨');
  test((await area.locator('.wk-media a').getAttribute('download'))==='주간 처리량.png','download');
  const link=area.locator('a[href*="guide"]');
  await link.evaluate(el=>el.addEventListener('click',e=>{
    e.preventDefault();
    el.dataset.activated=String(el.href===location.origin+'/guide');
  },{once:true}));
  await press(link);
  test(await link.getAttribute('data-activated')==='true','local link');
  const head=area.locator('h1,h2,h3').first();
  const jumps=[widget('목차').locator('button').first()];
  if(stage==='read')jumps.push(get('.wiki-toc button').first());
  for(const btn of jumps){
    await press(btn);
    const obstacle=await head.evaluate(async el=>{
      await new Promise(requestAnimationFrame);
      const b=el.getBoundingClientRect();
      const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      return el.contains(hit)?'':(hit?.className||hit?.tagName||'outside')+' at '+Math.round(b.y);
    });
    test(!obstacle,'TOC target obstructed by '+obstacle);
  }
};
