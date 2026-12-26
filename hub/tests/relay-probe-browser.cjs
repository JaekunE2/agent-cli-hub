'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {chromium}=require('playwright');

(async()=>{
  const read=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8');
  const sw={URL,self:{addEventListener(){}}};
  vm.runInNewContext(read('sw.js'),sw);
  const core=read('app-core.js'),start=core.indexOf('(function initRelayFallbackSW()');
  const script=core.slice(start,core.indexOf('\n})();',start)+6);
  const st={enabled:true,ok:true,fixedUrl:'https://relay.example/h/chb-test/'};
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const worker of [false,true]){
      const p=await b.newPage({viewport:{width:360,height:720}});
      p.setDefaultTimeout(3000);
      const body=worker?sw.renderProgressHtml({...st,primaryHost:'hub.invalid'}):'<body></body>';
      await p.route('**/*',r=>r.fulfill({body,contentType:'text/html'}));
      await p.addInitScript(st=>{
        window.api=async()=>st;
        window.esc=s=>s;
        window.fetch=async()=>window.received?{type:'opaque'}:new Response('down',{status:503});
      },st);
      await p.goto('http://hub.invalid/');
      if(!worker){
        await p.addScriptTag({content:script});
        await p.evaluate(()=>maybeShowRelayFallbackOverlay(true,false));
      }
      const badge=p.locator(worker?'#s2b':'[data-ro-s2b]');
      assert.equal(await badge.textContent(),'연결 대기');
      assert.equal(await p.locator('iframe').count(),0);
      await p.evaluate(()=>{
        window.received=true;
        window.dispatchEvent(new Event('online'));
      });
      assert.equal(await badge.textContent(),'응답 수신');
      if(worker)await p.locator('iframe').waitFor();
      else {
        await p.evaluate(()=>syncRelayFallbackSW({ok:true,enabled:false}));
        assert.equal(await p.locator('#hubRelaySwitchOverlay').count(),0);
      }
    }
    console.log('PASS relay probe, unverified responses and cancelled redirects');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
