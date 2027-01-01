'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const fixture=require('./wiki-components-fixture.cjs');
const output=path.resolve('dist/qa/wiki-components');
process.env.ACH_LANG='ko';
require('./phase-fixture.cjs')(fixture.seed,async({open,errors})=>{
  const rows=[],faults=[];
  fs.mkdirSync(output,{recursive:true});
  for(const width of [1280,390]){
    let external=0;
    const p=await open(width,async page=>{
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.testCopy=t}});
        document.addEventListener('copy',e=>e.preventDefault());
      });
      page.on('request',request=>{
        const url=new URL(request.url());
        if(/^https?:$/.test(url.protocol)&&url.hostname!=='127.0.0.1')external++;
      });
    },width===390);
    try{
      const body=(await fixture.body(p))+'\n\n[[점검 기록]] · '+width;
      for(const kind of ['group','project']){
        let checks=0;
        const id=kind+'-'+width,check=(ok,name)=>{checks++;if(!ok)faults.push(id+' '+name)};
        const root='.drw-panel:has(.wiki-layout)';
        const host=p.locator(root),get=selector=>host.locator(selector);
        const shot=async name=>host.screenshot({path:path.join(output,id+'-'+name+'.png'),animations:'disabled'});
        const press=el=>width===390?el.tap():el.press('Enter');
        const c={p,width,kind,body,root,id,host,get,shot,press,check,rows};
        c.audit=require('./wiki-components-audit.cjs')(c);
        try{
          await p.evaluate(async kind=>{
            applyTheme('light',{remote:true});
            const project=kind==='project';
            (await import('/group-wiki.js')).showWiki({id:project?'demo':'team',name:'검토'},document.body,project);
          },kind);
          await get('[data-note-mode]').waitFor();
          await require('./wiki-components-edit.cjs')(c);
          await require('./wiki-components-view.cjs')(c);
          console.log('END',id,checks,'checks');
        }catch(e){
          const where=e.stack?.match(/wiki-components-[a-z]+\.cjs:\d+/)?.[0]||'';
          faults.push(id+' '+where+' '+e.name+' '+e.message.split('\n')[0].split('?')[0].slice(0,90));
          if(await host.count())await shot('failure').catch(()=>{});
          await p.reload();
          await p.waitForFunction(()=>booted);
        }
      }
      a.equal(external,0);
    }finally{await p.close()}
  }
  console.log('PAGE ERRORS',errors.length);
  require('./wiki-components-report.cjs')(rows,faults);
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,800));process.exitCode=1});
