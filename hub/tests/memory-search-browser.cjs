'use strict';
const a=require('node:assert/strict');
require('./phase-fixture.cjs')(require('./memory-fixture.cjs'),async({post,open,data:{cwd,off,link}})=>{
  const run=(action,b)=>post('project-memory',{cwd,action,...b});
  await run('auto',{sessionId:off,mode:'off'});
  await run('save',{text:'기본 설정은 검토 후 적용하기로 했습니다.'});
  for(const width of [1280,390]){
    const p=await open(width);
    const top=()=>p.locator('.drw-backdrop').last();
    const key=k=>p.keyboard.press(k);
    await p.evaluate(cwd=>{openProjectMemory(cwd,'작업 중인 초안')},cwd);
    await p.locator('[data-memory-all]').check();
    const q=p.locator('input[aria-label="기록 검색"]');
    const fit=async()=>a.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(b=>b.scrollWidth-b.clientWidth))),0);
    const find=async(query,kind)=>{
      await q.fill(query);
      await key('Enter');
      const btn=top().locator('[data-memory-source="'+kind+'"]').first();
      await btn.waitFor();
      await fit();
      return btn;
    };
    await find('배포 기준','chat');
    await key('Tab');
    a.ok(await top().evaluate(d=>d.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')));
    await key('Escape');
    await (await find('회의 발언','meeting')).click();
    await p.locator('.drw-panel[aria-label^="회의록"]').getByText(/GPU 메모리 부족/).waitFor();
    await fit();
    await key('Escape');await key('Escape');
    await (await find('공용 위키 승인','wiki')).click();
    await top().locator('[data-doc]').getByText(/공용 위키 승인/).first().waitFor();
    await fit();
    await key('Escape');await key('Escape');
    a.equal(await p.locator('.drw-body textarea').inputValue(),'작업 중인 초안');
    await p.locator('[data-daily]').click();
    await top().locator('[type=checkbox]').check();
    await top().locator('[data-create]').click();
    await top().locator('[data-list]').getByText(/기본 설정/).waitFor();
    await fit();
    await top().getByText('출처 확인').click();
    const source=p.locator('.drw-panel[aria-label^="출처"]');
    await source.getByText(/기본 설정/).waitFor();
    await fit();await key('Escape');
    await source.waitFor({state:'detached'});
    await top().locator('[data-cancel]').click();
    await top().getByText('요약 취소됨').waitFor();
    await top().locator('[type=checkbox]').uncheck();
    await top().getByText('비활성',{exact:true}).waitFor();
    await top().locator('[type=date]').focus();
    await key('ArrowLeft');await key('Escape');
    a.equal(await p.locator('.drw-body textarea').inputValue(),'작업 중인 초안');
    await require('./memory-navigation.cjs')({p,find,link,top,key,fit});
    console.log('PASS integrated search, daily, keyboard and overflow',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
