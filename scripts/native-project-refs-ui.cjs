'use strict';
const a=require('node:assert/strict'),path=require('node:path');
async function check(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const [width,remote] of [[360,true],[1280,false]]){
      const page=await browser.newPage({viewport:{width,height:680},serviceWorkers:'block'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',r=>r.abort());
      await page.setContent('<main id="projectContent"></main>');
      await page.addScriptTag({path:path.resolve(__dirname,'../hub/public/project-refs-ui.js')});
      await page.evaluate(async remote=>{
        const file={name:'안내.md',size:7,mtime:123,ext:'.md',pinned:true};
        const data={files:[file],maxFileMb:remote?4:25};
        if(!remote){data.dir='local';file.path='local/file'}
        Object.assign(window,{IS_REMOTE:remote,viewGen:1,$:(s,root=document)=>root.querySelector(s),
          esc:s=>s.replaceAll('<','&lt;'),uiLocale:()=>'ko',state:{projects:[]},toast(){},
          api:async()=>structuredClone(data)});
        const render=()=>projectRefsView({id:'p',tasks:[]},1);
        await render();
        if(document.querySelector('[data-ref-pin]')?.getAttribute('aria-pressed')!=='true')throw Error('pin');
        file.pinned=false;
        await render();
      },remote);
      a.equal(await page.locator('[data-ref-pin]').getAttribute('aria-pressed'),'false');
      a.equal(await page.locator('[data-ref-copy]').count(),remote?0:1);
      a.ok((await page.locator('#refDrop').textContent()).includes(remote?'4MB':'25MB'));
      a.deepEqual(errors,[]);
    }
    console.log('PASS mobile and desktop project refs, pin-only refresh, file size and copy path visibility');
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e.message);process.exitCode=1});
