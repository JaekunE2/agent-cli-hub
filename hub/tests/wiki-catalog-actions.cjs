'use strict';
const a=require('node:assert/strict');
const pages=require('./ui-catalog/wiki-pages.cjs');
process.env.ACH_LANG='ko';
require('./phase-fixture.cjs')(require('./wiki-components-fixture.cjs').seed,async({open,post,server})=>{
 for(const project of [false,true]){
  const id=project?'demo':'team';
  const route=project?'project-wiki?id=demo':'session-groups/wiki?id=team';
  const ids={};
  for(const [name,title,parts] of pages){
   const r=await post(route+'&view=index',{action:'save',title,body:parts.join('\n\n'),
    format:name==='rich'?'html':'markdown',parent:'home'});
   a.equal(r.status,200);
   ids[name]=(await r.json()).selected;
  }
  a.equal(new Set(Object.values(ids)).size,7);
  for(const width of [1280,390]){
   const mobile=width===390;
   const p=await open(width,async page=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.addInitScript(()=>{
     Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.testCopy=t}});
     document.addEventListener('copy',e=>e.preventDefault());
    });
   },mobile);
   const hit=el=>mobile?el.tap():el.press('Enter');
   const panel=p.locator('.drw-panel:has(.wiki-layout)'),q=s=>panel.locator(s);
   const fit=async()=>a.deepEqual(await panel.evaluate(root=>[document.documentElement,...root.querySelectorAll(
    '.wiki-page,.drw-body,.wiki-layout,.group-note-preview,.wk-widget,.wiki-controls,.wiki-heading,.wiki-path'
   )].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className)),[]);
   for(const theme of ['light','dark','black','neural','matrix']){
    await p.evaluate(async({id,theme,project})=>{
     applyTheme(theme,{remote:true});
     (await import('/group-wiki.js')).showWiki({id,name:'QA'},document.body,project);
    },{id,theme,project});
    await q('[data-note-mode]').waitFor();
    a.equal(await p.getAttribute('html','data-theme'),theme);
    const ctx={p,a,hit,q,ids,pages,fit,server,route,mobile};
    await require('./wiki-catalog-nav.cjs')(ctx);
    await require('./wiki-catalog-blocks.cjs')(ctx);
    await p.keyboard.press('Escape');
    await panel.waitFor({state:'detached'});
    console.log('PASS wiki',id,width,theme);
   }
   await p.close();
  }
 }
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,240),e.stack?.match(/wiki-catalog-[\w-]+.cjs:\d+/g));process.exitCode=1});
