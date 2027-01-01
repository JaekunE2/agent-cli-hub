'use strict';
const a=require('node:assert/strict');
process.env.ACH_LANG='ko';
require('./phase-fixture.cjs')(require('./wiki-diagram-editor.cjs').seed,async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width,page=>page.addInitScript(()=>{
      window.copies=[];
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}});
    }),width===390);
    try{
      await p.evaluate(async()=>(await import('/group-wiki.js')).showWiki({id:'demo',name:'테스트'},document.body,true));
      const hit=s=>width===390?p.locator(s).tap():p.locator(s).press('Enter');
      const checked=async s=>a.ok(await p.locator(s).isVisible(),s);
      await hit('[data-note-mode]');
      a.ok(await p.locator('[data-note-save]').isDisabled());
      const code='flowchart LR\n  A[시작] --> B[끝 '+width+']';
      await p.locator('.wk-editor textarea').fill('### 그림\n\n```mermaid\n'+code+'\n```');
      await hit('[data-note-save]');
      const card='article .mermaid-card ';
      await p.locator(card+'.mermaid-host svg').waitFor({timeout:30000});
      await hit(card+'[data-mermaid-toggle]');
      await checked(card+'.mermaid-src');
      a.equal(await p.locator(card+'.mermaid-host').isVisible(),false);
      await hit(card+'[data-copy-code]');
      a.deepEqual(await p.evaluate(()=>window.copies),[code]);
      await hit(card+'[data-mermaid-toggle]');
      await checked(card+'.mermaid-host svg');
      await hit(card+'[data-preview-code]');
      const modal='#pvmBody';
      await p.locator(modal+' .mermaid-host svg').waitFor();
      const source=p.locator('[data-pvm=source]');
      const covered=await source.evaluate(b=>{
        const box=b.getBoundingClientRect();
        const hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
        return b.contains(hit)?'':(hit?.className||hit?.tagName||'outside');
      });
      if(covered){
        await p.screenshot({path:'dist/qa/astra-wiki/covered-'+width+'.png'});
        a.fail('preview covered by '+covered);
      }
      await hit('[data-pvm=source]');
      a.ok((await p.locator(modal).textContent()).includes('flowchart'));
      await hit('#pvmCopy');
      a.deepEqual(await p.evaluate(()=>window.copies),[code,code]);
      await hit('[data-pvm=preview]');
      await p.locator(modal+' .mermaid-host svg').waitFor();
      await hit('#pvmClose');
      await checked(card+'.mermaid-host');
      await hit(card+'[data-preview-code]');
      await p.keyboard.press('Escape');
      await p.locator(modal).waitFor({state:'hidden'});
      await checked(card+'.mermaid-host');
      if(width===1280)a.ok(await p.locator(card+'[data-preview-code]').evaluate(b=>b.matches(':focus')));
      await require('./wiki-diagram-editor.cjs').check(p,card,hit,code,width);
      console.log('PASS diagram, source, preview, copy, return, edit, export and recovery',width);
    }finally{await p.close()}
  }
}).catch(e=>{console.error(e.message.split('\n')[0].split('?')[0].slice(0,96),
  e.stack?.match(/wiki-(?:code-actions-browser|diagram-editor)\.cjs:\d+/g));process.exitCode=1});
