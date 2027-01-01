'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');

module.exports=async({p,q,cwd,response,errors})=>{
  const file=cwd+'/tiny.css';
  const click=s=>q(s).click();
  const done=async(op,s,status=200)=>{
    const req=response(op);
    await click(s);
    const r=await req;
    a.equal(r.status(),status,op);
    await p.locator('.preview-lab[aria-busy=false]').waitFor();
    return r.json();
  };
  await click('[data-lab-actions] summary');
  await q('[data-pick]').check();
  a(await q('[data-save]').isDisabled());
  const picked=await done('pick','[data-views] img');
  a.match(picked.selector,/go/);
  a.deepEqual(picked.sheets,['tiny.css']);
  const parent=await done('parent','[data-selection] [aria-label$="상위 요소"]');
  a.match(parent.selector,/wrap/);
  await q('[data-sheet]').selectOption('tiny.css');
  await q('[data-style] select').selectOption('padding');
  const stage=async n=>{
    await q('[data-style] input[type=number]').fill(n);
    const data=await done('style','[data-style] button:not([type])');
    a.equal(data.pending,1);
    a(await q('[data-save]').isEnabled());
    await click('[data-save]');
  };
  await stage('5');
  const ok=p.locator('.hub-confirm [value=ok]');
  const save=response('apply');
  await ok.click();
  a.equal((await save).status(),200);
  await q('[data-lab-status]').filter({hasText:'CSS에 스타일을 반영했습니다.'}).waitFor();
  a.match(fs.readFileSync(file,'utf8'),/padding: 5px !important;/);
  await stage('9');
  fs.appendFileSync(file,'\n/* concurrent change */');
  const before=fs.readFileSync(file);
  const conflict=response('apply');
  await ok.click();
  const rejected=await conflict;
  a.equal(rejected.status(),409);
  await q('[data-lab-status]').filter({hasText:(await rejected.json()).error}).waitFor();
  a.deepEqual(fs.readFileSync(file),before);
  a.match(await q('[data-pending]').textContent(),/1건/);
  // Only Chromium's resource error for the expected source conflict is allowed.
  if(errors.length){
    a.equal(errors.length,1);
    a.match(errors.shift(),/^Failed to load resource: .*409 /);
  }
  a.equal((await done('reset','[data-op=reset]')).pending,0);
  a(await q('[data-save]').isDisabled());
  await click('[data-lab-actions] summary');
};
