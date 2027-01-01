'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(require('./memory-fixture.cjs'),async({post,open,data:{cwd}})=>{
  const shared=async()=>(await post('shared-library',{action:'list'})).json();
  for(const width of [1280,390]){
    const page=await open(width);
    await page.evaluate(()=>select({kind:'appearance'}));
    await page.locator('.settings-find input').fill('프로젝트 기억 저장소');
    await page.locator('[data-memory-size]').filter({hasText:/개/}).waitFor();
    a.equal(await page.locator('[data-memory-all],[data-memory-share],[data-daily]').count(),0);
    const text='공통 검토 절차를 확인한 후 적용합니다. '+width;
    const title='공통 절차 '+width;
    const before=await shared();
    let release;
    const pending=new Promise(done=>release=done);
    const isList=r=>r.url().endsWith('/api/project-memory')&&r.postDataJSON()?.action==='list';
    await page.route('**/api/project-memory',async route=>{
      if(isList(route.request()))await pending;
      await route.fallback();
    });
    const loading=page.waitForRequest(isList);
    await page.evaluate(({cwd,text})=>openProjectMemory(cwd,text),{cwd,text});
    const original=page.locator('.drw-panel[aria-label="프로젝트 기억"]');
    try{
      await loading;
      a.ok(await original.locator('[data-memory-share]').isDisabled());
    }finally{release()}
    await original.locator('[data-memory-share]:enabled').press('Enter');
    const editor=page.locator('.shared-editor');
    await editor.waitFor();
    a.equal(await editor.count(),1);
    a.equal(await editor.locator('textarea').inputValue(),text);
    a.equal((await shared()).pages.length,before.pages.length);
    await editor.locator('input[placeholder="예: 배포 기준"]').fill(title);
    a.equal(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(b=>b.scrollWidth-b.clientWidth))),0);
    await page.locator('[data-publish]').click();
    await editor.waitFor({state:'detached'});
    const after=await shared();
    a.equal(after.pages.length,before.pages.length+1);
    a.ok(after.pages.some(row=>row.id==='raw/'+title+'.md'&&row.text.includes(text)));
    await page.keyboard.press('Escape');
    a.equal(await original.locator('textarea').inputValue(),text);
    console.log('PASS explicit shared wiki draft review + publish + retained original',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
