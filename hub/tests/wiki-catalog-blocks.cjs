'use strict';
module.exports=async({p,a,hit,q,ids,fit,server,route,mobile,show})=>{
 const article=q('article.group-note-preview'),get=s=>article.locator(s);
 const tabs=get('[data-kind=탭]');
 for(const [index,label] of [[1,'휴대폰과 PC'],[2,'배포 일정'],[0,'저장과 복원']]){
  const tab=tabs.locator('button').nth(index);
  await hit(tab);
  a.equal(await tab.getAttribute('aria-pressed'),'true');
  a.equal(await tabs.locator('[aria-pressed=true]').count(),1);
  a.ok((await tabs.locator('p').innerText()).includes(label));
 }
 const box=get('.wk-check').nth(1);
 const old=await box.isChecked();
 const ready=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes(route));
 if(mobile)await box.tap();else await box.press('Space');
 a.equal((await ready).status(),200);
 await q('.wiki-heading').waitFor();
 await p.waitForFunction(()=>!document.querySelector('.wiki-layout').inert);
 a.equal(await box.isChecked(),!old);
 const raw=await server.api(route+'&view=page&page='+ids.tabs);
 a.equal(raw.status,200);
 a.ok((await raw.json()).page.body.includes(old?'[ ] 작은':'[x] 작은'));
 await show('notice');
 for(const toggle of await get('details').all()){
  for(const state of [true,false]){
   await hit(toggle.locator('summary'));
   a.equal(await toggle.evaluate(n=>n.open),state);
   a.equal(await toggle.locator(':scope > div').isVisible(),state);
  }
 }
 await show('code');
 for(const code of await get('.codeblk').all()){
  await hit(code.locator('[data-copy-code]'));
  a.equal(await p.evaluate(()=>window.testCopy),await code.locator('pre').textContent());
 }
 await show('stats');
 a.equal(await get('math').count(),1);
 a.deepEqual(await get('meter').evaluateAll(els=>els.map(e=>e.value)),[98,86,72]);
 await show('links');
 await hit(get('[data-page="'+ids.stats+'"]').first());
 await get('math').waitFor();
 await show('diagram');
 await get('.mermaid-host.ready svg').waitFor({timeout:20000});
 await fit();
 for(const visible of [true,false]){
  await hit(get('[data-mermaid-toggle]'));
  a.equal(await get('.mermaid-src').isVisible(),visible);
  a.equal(await get('.mermaid-host svg').isVisible(),!visible);
 }
 await show('rich');
 a.equal(await get('table tr').count(),3);
 await fit();
};
