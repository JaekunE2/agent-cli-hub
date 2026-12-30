'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
module.exports=async({check,page,server,dir,idOf})=>{
  await check('32',async()=>{
    for(const i of [2,3]){
      const cwd=path.join(dir,'.hub-worktrees','qa-'+i);
      const [res]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects/floorplan',{timeout:7000}),
        page.evaluate(id=>select({kind:'recent',id},'floorplan'),idOf(i))
      ]);
      assert.equal(new URL(res.url()).searchParams.get('cwd'),cwd);
      assert.equal((await res.json()).floorplan.rootDir,cwd);
      await page.waitForSelector('#standaloneFloorplanHost #fmRescan',{timeout:5000});
    }
    return {projects:2};
  });

  await check('25',async()=>{
    await page.evaluate(()=>select({kind:'home'}));
    const buttons=page.locator('#homeLists .record-delete');
    await buttons.first().waitFor({timeout:5000});
    const id=await buttons.first().getAttribute('data-hide-record');
    assert.ok(Array.from({length:52},(_,i)=>idOf(i)).includes(id),'fixture session only');
    const target=page.locator('#homeLists [data-hide-record="'+id+'"]');
    await target.first().click({timeout:5000});
    const dialog=page.locator('dialog.hub-confirm[open]');
    assert.match(await dialog.innerText({timeout:3000}),/원본.*복구/);
    await dialog.locator('[value="ok"]').click();
    await target.first().waitFor({state:'detached',timeout:5000});
    await page.reload({waitUntil:'domcontentloaded'});
    await buttons.first().waitFor({timeout:6000});
    assert.equal(await target.count(),0);
    const recent=await (await server.api('recent?fresh=1&n=100')).json();
    assert.ok(recent.sessions.length>0&&!recent.sessions.some(r=>r.sessionId===id));
    return {removed:true,persisted:true};
  });
};
