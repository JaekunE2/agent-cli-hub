'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(require('./memory-transcripts-fixture.cjs'),async({open,post,data})=>{
  const {cwd,a:sessionId,date,name,query}=data;
  const link=async(op,args={})=>{
    const r=await post('project-memory',{action:'transcript-link',op,cwd,projectId:'demo',sessionId,...args});
    a.equal(r.status,200);
    return r.json();
  };
  for(const width of [1280,390]){
    let calls=0;
    const p=await open(width,async page=>{
      page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/calls/'))calls++});
      await page.addInitScript(()=>{
        window.audioRequested=false;
        if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{
          window.audioRequested=true;throw Error('Microphone blocked');
        };
      });
    });
    await p.waitForFunction(()=>typeof showTranscript==='function'&&typeof showMemoryTranscript==='function'
      &&showTranscript!==showMemoryTranscript);
    await p.evaluate(({cwd,sessionId})=>openProjectMemory(cwd,'작업중 초안','codex '+sessionId+' #1'),{cwd,sessionId});
    const view=p.locator('.drw-panel').filter({has:p.locator('[data-memory-all]')});
    const config=view.locator('[data-transcripts]');
    const en=process.env.ACH_LANG==='en';
    const consent=async value=>{
      const dialog=p.locator('dialog.hub-confirm[open]');
      if(en)a.doesNotMatch(await dialog.innerText(),/[가-힣]/);
      await dialog.locator('button[value='+value+']').click();
    };
    const fit=async()=>a.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(d=>d.scrollWidth-d.clientWidth))),0);
    await view.locator('[data-memory-all]').check();
    await config.locator('summary').press('Enter');
    a.equal(await p.locator('html').getAttribute('lang'),process.env.ACH_LANG||'ko');
    const add=async value=>{
      await config.locator('[data-transcript-date]').fill(date);
      await config.locator('[data-transcript-name]').fill(name);
      await config.locator('[data-transcript-add]').press('Enter');
      await consent(value);
      if(value==='ok'){
        await config.locator('[data-transcript-remove]').waitFor();
        if(en)a.doesNotMatch(await config.innerText(),/[가-힣]/);
        a.equal(await config.locator('[data-transcript-name]').inputValue(),'');
        await fit();
      }
    };
    await add('cancel');
    a.deepEqual((await link('list')).links,[]);
    await require('./memory-transcripts-view.cjs')({p,view,config,consent,add,fit,link,query,en});
    a.equal(await view.locator('textarea').inputValue(),'작업중 초안');
    a.equal(await p.evaluate(()=>window.audioRequested),false);
    a.equal(calls,0);
    console.log('PASS opt-in, locate, unlink, privacy, keyboard, draft and overflow',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
