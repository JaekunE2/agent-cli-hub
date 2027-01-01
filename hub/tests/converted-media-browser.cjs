'use strict';
const a=require('node:assert/strict'),path=require('node:path');

const fixture=require('./converted-media-fixture.cjs');
fixture(async({sid,browser,origin,key,server})=>{
  for(const width of [1280,390]){
    const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
    const errors=[];
    p.setDefaultTimeout(16000);
    p.on('pageerror',e=>errors.push(e.name));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.type())});
    await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await p.goto(origin+'/?t='+key);
    await p.waitForFunction(id=>booted&&recentSession(id),sid);
    await p.evaluate(id=>select({kind:'recent',id},'files'),sid);
    await fixture.pathChips(p);
    const card=label=>p.locator('.artifact-open').filter({hasText:label});
    await card('silent.wav').click({button:'right'});
    await p.locator('.art-ctx-item').filter({hasText:'F_Converter'}).click();
    const modal=p.locator('dialog[aria-label="F_Converter"]');
    const saved=[];
    for(const ext of ['ogg','flac']){
      await modal.locator('select[aria-label="저장 형식"]').selectOption(ext);
      const run=p.waitForResponse(r=>r.url().includes('/api/converter-kit?op=run'));
      await modal.getByRole('button',{name:'변환하기',exact:true}).click();
      const response=await run;
      a.equal(response.status(),200,'Filee → '+ext);
      a.equal(response.headers()['x-output-format'],ext);
      const reply=p.waitForResponse(r=>r.url().includes('/api/artifacts/converted?'));
      await modal.locator('[data-conv-save]:enabled').press('Enter');
      const result=await reply;
      a.equal(result.status(),200);
      saved.push(path.basename((await result.json()).path));
      await modal.locator('output').filter({hasText:'산출물 등록 완료'}).waitFor();
    }
    await p.keyboard.press('Escape');
    await modal.waitFor({state:'detached'});
    const items=(await(await server.api('artifacts?session='+sid)).json()).items;
    for(const name of saved){
      const item=items.find(x=>x.name===name);
      a.equal(item.kind,'audio');
      const r=await server.api('artifact-file?'+new URLSearchParams({session:sid,path:item.path}));
      a.equal(r.headers.get('content-type'),'audio/'+item.ext);
      a.equal(Buffer.from(await r.arrayBuffer()).toString('ascii',0,4),item.ext==='ogg'?'OggS':'fLaC');
      await card(name).press('Enter');
      await p.waitForFunction(()=>{
        const n=document.querySelector('dialog audio')?.duration;
        return n>0&&Number.isFinite(n);
      });
      a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.keyboard.press('Escape');
      await p.locator('dialog audio').waitFor({state:'detached'});
    }
    a.deepEqual(errors,[]);
    console.log('PASS',width,'silent WAV, Filee OGG/FLAC, registered audio preview');
  }
}).catch(e=>{console.error(e);process.exitCode=1});
