'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const day='2026-01-02',name='meeting.wav',text='[00:02:12] 검토 완료\n<em>텍스트로만 표시</em>';
require('./phase-fixture.cjs')(dir=>{
  const write=(n,data)=>{
    const file=path.join(dir,n);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data);
  };
  if(process.env.HUB_STAGED_CHECK&&process.env.HUB_NATIVE_DEV==='0'){
    a.ok(fs.statSync(path.join(dir,'plugins/call-digest/ui.js')).isFile());
  }else write('plugins/call-digest/ui.js',fs.readFileSync('hub/plugins/call-digest/ui.js'));
  write('config.json',JSON.stringify({callDigest:{source:{type:'local',dir:path.join(dir,'local')},
    transcriptsDir:path.join(dir,'text'),summariesDir:path.join(dir,'summaries'),summary:{via:'none'}}}));
  write('local/'+day+'/'+name,'');
  write('text/'+day+'/'+name+'.txt',text);
  write('summaries/'+day+'.md','기존 회의 요약');
},async ctx=>{
  const {server,open}=ctx;
  const calls=require('./addons/calls.cjs');
  const request='calls/transcript?date='+day+'&name='+name;
  a.equal((await server.api(request,{headers:{}})).status,401);
  const r=await server.api(request);
  a.equal(r.headers.get('cache-control'),'no-store');
  a.equal(await r.text(),text);
  const record=await (await server.api('calls/day?date='+day)).json();
  a.equal(record.canRun,false);
  a.equal(record.recordings[0].size,0);
  for(const width of [1280,390]){
    let writes=0;
    const p=await open(width,async page=>{
      await page.route('**/api/calls/**',route=>{
        if(route.request().method()==='GET')return route.fallback();
        writes++;return route.abort();
      });
      await page.addInitScript(()=>{
        window.captureCalls=0;
        if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{window.captureCalls++;throw Error('No capture')};
      });
    },width===390);
    await calls.enabled(p);
    await p.evaluate(id=>select({kind:'calls',id}),day);
    await p.locator('#cdDay').getByText(/기존 회의 요약/).first().waitFor();
    a.equal(await p.locator('[data-rerun]').count(),0);
    await p.locator('[data-tr]').press('Enter');
    const pre=p.locator('.drw-panel pre');
    a.equal(await pre.textContent(),text);
    a.equal(await pre.locator('em').count(),0);
    a.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(el=>el.scrollWidth-el.clientWidth))),0);
    await p.keyboard.press('Escape');await pre.waitFor({state:'detached'});
    a.equal(writes,0);
    a.equal(await p.evaluate(()=>window.captureCalls),0);
    await p.close();
    console.log('PASS read-only synthetic transcript and summary',width);
  }
  await calls.off(ctx);
}).catch(e=>{console.error(e);process.exitCode=1});
