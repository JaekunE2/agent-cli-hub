'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const scenario=require('./phase-fixture.cjs');
scenario(require('./version-evidence-seed.cjs'),async({open,data,server,post})=>{
  const {sid,file,generation}=data;
  const doc=async()=> (await server.api('transcript?id='+sid)).json();
  const content=await server.api('artifact-file?session='+sid+'&path='+encodeURIComponent(file));
  a.equal(content.status,200);
  const version=content.headers.get('etag');
  a.ok(version);
  await content.text();
  const input={sid,path:file,at:1,stamp:(await doc()).messages[1].ts,kind:'data',
    version,evidence:{actual:1},criteria:{expected:1}};
  const check=await require('./version-evidence-origin.cjs')({input,doc,post,server,generation});
  for(const width of [1280,390]){
    const p=await open(width);
    const mtime=fs.statSync(file).mtime;
    fs.writeFileSync(file,width===1280?'[2]':'[3]');
    fs.utimesSync(file,mtime,mtime);
    await p.evaluate(id=>select({kind:'recent',id},'chat'),sid);
    const badge=p.locator('[data-evidence-tier="prepared"]:visible').first();
    await badge.waitFor();
    a.match(await badge.textContent(),/미검증/);
    const history=p.locator('details.chat-work-card').filter({hasText:'검증 실행 이력'}).first();
    await history.locator('summary').focus();
    await p.keyboard.press('Enter');
    const origin=history.locator('[data-generation-run]');
    await origin.waitFor();
    a.equal(await origin.count(),1);
    a.equal(await origin.getAttribute('data-generation-run'),generation);
    a.ok((await origin.textContent()).includes(generation));
    a.equal(await history.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    a.equal(await p.locator('.chat-work-observations [data-generation-run]').count(),0);
    const retry=p.locator('[data-verification-run]:visible').first();
    await retry.focus();
    await p.keyboard.press('Enter');
    await p.getByText('요청 1개 · 실제 1개',{exact:true}).first().waitFor();
    const {verificationRuns:r}=await doc();
    await check(r);
    a.equal(r[0].current,true);
    a.equal(r[1].current,false);
    a.equal(r[0].previousId,r[1].id);
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.close();
    console.log('PASS current version, prior evidence, recheck',width);
  }
  await require('./version-evidence-revision.cjs')({input,post,server,doc,data,open});
}).catch(e=>{console.error(e);process.exitCode=1});
