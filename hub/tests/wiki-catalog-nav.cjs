'use strict';
module.exports=async ctx=>{
 const {p,a,hit,q,ids,pages,fit}=ctx;
 const side=q('.wiki-layout > details'),links=side.locator('nav [data-page]');
 const menu=async()=>{
  if(!await side.evaluate(n=>n.open))await hit(side.locator(':scope > summary'));
 };
 const find=k=>side.locator('nav [data-page="'+ids[k]+'"]');
 const show=ctx.show=async k=>{
  await menu();
  await hit(find(k));
  const title=pages.find(r=>r[0]===k)[1];
  const h=q('.wiki-heading h2');
  await h.filter({hasText:title}).waitFor();
  a.equal(await h.innerText(),title);
  a.equal(await h.evaluate(e=>e===document.activeElement),true);
  a.equal(await find(k).getAttribute('aria-current'),'page');
  await fit();
 };
 await menu();
 a.equal(await links.count(),8);
 const fold=side.locator('[data-fold=home]');
 for(const count of [1,8]){
  await hit(fold);
  a.equal(await links.count(),count);
  a.equal(await fold.getAttribute('aria-expanded'),String(count===8));
 }
 const search=side.locator('input[type=search]');
 await search.fill('결과없는검색');
 await side.locator('nav .ums').waitFor();
 a.equal(await links.count(),0);
 await search.fill('오른쪽과아래');
 await search.fill('선택해 배포');
 await find('tabs').waitFor();
 a.equal(await links.count(),1);
 await search.fill('');
 await show('tabs');
 const star=q('[data-star]');
 const choose=async list=>{
  const b=side.locator('[data-list='+list+']');
  await hit(b);
  a.equal(await b.getAttribute('aria-pressed'),'true');
 };
 await hit(star);
 await menu();
 await choose('star');
 a.equal(await links.count(),1);
 a.equal(await links.getAttribute('data-page'),ids.tabs);
 await hit(star);
 a.equal(await links.count(),0);
 await choose('recent');
 a.equal(await links.count(),8);
 await choose('all');
 await p.evaluate(()=>document.fonts.ready.then(()=>true));
};
