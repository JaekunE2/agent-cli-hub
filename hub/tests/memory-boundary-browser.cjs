'use strict';
const a=require('node:assert/strict');
module.exports=async({open,post,data:{a:id,b,cwd}})=>{
  const r=await post('project-memory',{action:'auto',cwd,sessionId:id,mode:'inherit'});
  a.equal((await r.json()).context.state,'high');
  for(const width of [1280,390]){
    const page=await open(width);
    for(const [session,label] of [[id,'컨텍스트 80% 도달'],[b,'컨텍스트 사용량 미제공']]){
      await page.evaluate(({cwd,session})=>{openProjectMemory(cwd,'','codex '+session+' #1')},{cwd,session});
      const panel=page.locator('[data-auto-info]');
      await panel.filter({hasText:label}).waitFor();
      a.ok(await page.locator('[data-auto-wrap]').innerText().then(v=>v.includes('관련 스킬 ID 1개까지 제안')));
      a.equal(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
        ...[...document.querySelectorAll('.drw-body')].map(d=>d.scrollWidth-d.clientWidth))),0);
      const mode=page.locator('[data-mode]');
      await mode.focus();
      await page.keyboard.press('Tab');
      a.ok(await page.evaluate(()=>document.activeElement.matches(':focus-visible')));
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'detached'});
    }
    console.log('PASS context status, keyboard and overflow',width);
  }
};
