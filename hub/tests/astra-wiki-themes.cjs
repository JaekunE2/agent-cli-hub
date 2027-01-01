'use strict';
const a=require('node:assert/strict');
const contrast=require('./wiki-components-contrast.cjs');
module.exports=async({p,width,project},stage)=>{
 if(stage==='read')stage=project?'project':'group';
 const root='.drw-panel:last-child';
 const selectors=['.wiki-layout .wiki-toc button','.wiki-layout .wiki-heading h2',
  '.wiki-layout [aria-current=page]','.wiki-filters [aria-pressed=true]','[data-note-mode]',
  '.wk-widget button[aria-pressed=true]','[data-map] button','[data-wiki-work] summary',
  '[data-wiki-work]>small:last-of-type'];
 const ratios=[];
 for(const t of ['light','dark','black','neural','matrix']){
  await p.evaluate(async t=>{
   applyTheme(t,{remote:true});
   await document.fonts.ready;
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  },t);
  a.equal(await p.getAttribute('html','data-theme'),t);
  if(process.env.HUB_THEME_SHOTS==='1')await p.screenshot({
   path:'dist/qa/astra-wiki/'+width+'-'+stage+'-'+t+'.png',animations:'disabled'});
  const clipped=await p.locator(root).last().evaluate(el=>[el,...el.querySelectorAll(
   '.wiki-layout,.wiki-toc,.wiki-heading h2,.wiki-row button,.wiki-page,article,.wk-widget,.wk-widget button,.shared-editor,.wiki-toc button,.drw-body'
  )].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.tagName));
  a.deepEqual(clipped,[],t+' '+stage+' '+clipped);
  const colors=await p.evaluate(contrast,selectors);
  a.ok(Object.keys(colors).length>0);
  for(const [el,ratio] of Object.entries(colors))a.ok(ratio>=4.5,t+' '+el+' '+ratio);
  ratios.push(Math.min(...Object.values(colors)));
 }
 console.log(width,stage,ratios);
};
