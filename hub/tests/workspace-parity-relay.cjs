'use strict';
const a=require('node:assert/strict');
module.exports=async(start,forwarded,route)=>{
  const headers={'x-real-ip':'192.0.2.1'};
  const raw=await forwarded(route);
  a.equal(raw.status,200);
  const data=await raw.json();
  a.equal(data.referenceCount,1);
  for(const key of ['primaryCwd','referenceDirs','trustSummary','applied'])a.equal(key in data,false);
  const denied=await forwarded(route,'PUT');
  a.equal(denied.status,403);
  for(const remote of [true,false]){
    const ctx=await start(async page=>{
      await page.addInitScript(()=>{window.HUB_RELAY=true});
      if(remote)await page.route(url=>url.pathname.endsWith('/folders'),r=>{
        const orig=r.request();
        if(new URL(orig.url()).origin!==new URL(page.url()).origin)return r.abort();
        return r.fallback({headers:{...orig.headers(),...headers}});
      });
    });
    const {page:p,main,ref,badge,dialog,detail,show,close,fit,get,width,en}=ctx;
    a.ok(!(await badge.getAttribute('title')).includes(main));
    const reply=p.waitForResponse(r=>r.url().endsWith('/folders')&&r.request().method()==='GET');
    await show();
    a.equal('primaryCwd' in await (await reply).json(),!remote);
    await detail.getByText(en?'Reference folders 1':'참조 폴더 1',{exact:true}).waitFor();
    for(const path of [main,ref])a.ok(!(await dialog.innerHTML()).includes(path));
    a.equal(await dialog.locator('[data-folder-main],[data-folder-add],[data-approve-folder]').count(),0);
    await fit();await close();
    a.equal((await get()).revision,2);
    await p.close();
    console.log('PASS workspace read-only relay with '+(remote?'redacted':'legacy full')+' payload',width);
  }
};
