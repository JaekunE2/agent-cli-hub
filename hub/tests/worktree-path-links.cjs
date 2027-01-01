'use strict';
const a=require('node:assert/strict');
module.exports=async({p,mobile,data,jump,reads})=>{
  const [root,operator]=data.sessions;
  const click=async name=>{
    const chip=p.getByRole('link',{name,exact:true});
    return mobile?chip.tap():chip.press('Enter');
  };
  const close=async selector=>{
    await p.keyboard.press('Escape');
    await p.locator(selector).waitFor({state:'detached'});
  };
  const ta=p.locator('[data-cw-ta]');
  for(const link of ['절대','절대행','일반절대','일반절대행','상대','상대행']){
    await click(link);
    await p.locator('[data-cw-ta]:enabled').waitFor();
    a.equal((await ta.inputValue()).split('\n')[2],'dev_rust');
    a.equal(await p.locator('[data-cw-line-badge]').innerText(),link.endsWith('행')?'L3':'L1');
    const req=reads.at(-1).searchParams;
    a.ok(req.get('cwd')===root.cwd);
    a.ok(req.get('path')===(link.startsWith('상대')?data.rel:data.file));
    await close('[data-cw-ta]');
  }
  await click('문서');
  await p.locator('[data-markdown-body]').getByText('합성 문서').waitFor();
  a.ok(reads.at(-1).searchParams.get('cwd')===root.cwd);
  await close('[data-markdown-body]');
  const before=reads.length;
  await click('등록문서');
  await p.locator('[data-markdown-body]').getByText('허용한 문서').waitFor();
  a.deepEqual(reads.slice(before).map(u=>u.pathname),['/api/artifact-file']);
  a.equal(reads.at(-1).searchParams.get('session'),root.sid);
  a.ok(reads.at(-1).searchParams.get('path')===data.note);
  await close('[data-markdown-body]');
  await click('산출물');
  await p.locator('.pv-body,#avBody').getByText('허용한 산출물').waitFor();
  a.ok(reads.at(-1).searchParams.get('path')===data.report);
  a.equal(reads.at(-1).searchParams.get('session'),root.sid);
  await p.locator('[data-pv-close]:visible,#avClose:visible').first().click();
  await click('그림');
  await p.waitForFunction(()=>document.querySelector('#avBody img')?.naturalWidth===1);
  a.ok(reads.at(-1).searchParams.get('cwd')===root.cwd);
  a.equal(reads.at(-1).searchParams.get('raw'),'1');
  await p.locator('#avClose').click();
  const sheetStart=reads.length;
  await click('표');
  await require('./worktree-path-sheet.cjs')(p,data,reads,sheetStart);
  async function denied(name){
    const start=reads.length;
    const before=await p.locator('.toast-item').elementHandles();
    await click(name);
    await p.waitForFunction(old=>[...document.querySelectorAll('.toast-item')].some(el=>
      !old.includes(el)&&el.innerText.includes('현재 세션의 작업 폴더 밖')),before);
    a.equal(reads.length,start);
    a.equal(await ta.count(),0);
  }
  await denied('형제');
  await denied('형제행');
  await jump(operator);
  for(const name of ['절대','절대행','문서','그림','표','산출물','등록문서'])await denied(name);
};
