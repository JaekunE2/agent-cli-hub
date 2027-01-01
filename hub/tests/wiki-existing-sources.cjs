'use strict';
const a=require('node:assert/strict');
module.exports=async({p,api,fit,width,data})=>{
  const {cwd,a:sessionId,link}=data;
  const mem=(action,b)=>api('project-memory',{action,cwd,...b});
  a.equal((await mem('auto')).enabled,false);
  const title='기존 배포 검토 '+width;
  const {review}=await api('projects/demo/collab/reviews',{id:'meeting',title,addEvidence:{summary:'보완 사항 '+width,fromSessionId:sessionId}});
  a.equal(review.title,title);
  a.ok(review.evidence.some(e=>e.id==='e1'));
  a.equal(review.evidence.at(-1).summary,'보완 사항 '+width);
  await p.evaluate(cwd=>openProjectMemory(cwd,'작성하던 초안'),cwd);
  const all=p.locator('[data-memory-all]');
  a.equal(await all.isChecked(),false);
  await all.check();
  const search=p.locator('input[aria-label="기록 검색"]'),esc=()=>p.keyboard.press('Escape');
  const result=p.locator('.drw-panel[aria-label="프로젝트 통합 검색"]');
  async function find(query,type){
    await search.fill(query);await search.press('Enter');
    const item=result.locator('[data-memory-source="'+type+'"]').first();
    await item.waitFor();await fit();return item;
  }
  async function revoke(btn){
    await btn.click();
    await result.getByText(/자료가 변경되었거나/).waitFor();
    a.equal(await result.locator('article').count(),0);
    await esc();await result.waitFor({state:'detached'});
  }
  const evidence=await find('GPU 메모리 부족','meeting');
  await evidence.press('Enter');
  const detail=p.locator('.drw-panel[aria-label^="회의록"]');
  await detail.getByText(/GPU 메모리 부족/).waitFor();
  a.ok((await detail.innerText()).includes(title));
  await fit();await esc();await detail.waitFor({state:'detached'});
  await mem('auto',{sessionId,mode:'off'});
  await revoke(evidence);
  await mem('auto',{sessionId,mode:'inherit'});
  const file=await find('보고서 확정','artifact');
  await file.click();
  await p.locator('#avBody mark').filter({hasText:'00:02:12'}).waitFor();
  await fit();await p.locator('#avClose').click();
  link(false);await revoke(file);link(true);
  await require('./wiki-existing-shared.cjs')({p,api,fit,width,find,revoke,esc});
  a.equal(await p.locator('.drw-body textarea').inputValue(),'작성하던 초안');
  await esc();
};
