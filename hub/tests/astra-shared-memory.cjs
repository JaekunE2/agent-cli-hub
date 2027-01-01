'use strict';
const a=require('node:assert/strict');
module.exports=async({p,q,key,act,button,data,list})=>{
  const original='작성하던 회의록';
  const memory=q('.drw-panel[aria-label="프로젝트 기억"]'),field=memory.locator('textarea');
  await p.evaluate(([cwd,draft])=>openProjectMemory(cwd,draft),[data.cwd,original]);
  await act(q('[data-memory-shared]'));
  await act(button('현재 내용 공유'));
  a.equal(await q('.wk-editor textarea').inputValue(),original);
  await key('Escape');
  await act(q('.hub-confirm [value=ok]'));
  await q('[data-doc]>details>summary').last().press('Enter');
  await act(button('입력창에 인용'));
  await q('.mw-grid').waitFor({state:'detached'});
  const value=await field.inputValue();
  a.ok(value.startsWith(original)&&value.includes('[Hub 공용 위키]'));
  await key('Escape');
  await memory.waitFor({state:'detached'});
  await p.evaluate(()=>openSharedLibrary({selected:'concepts/계획.md',binding:'invalid'}));
  await q('.mw-grid .ums').filter({hasText:'다시 검색'}).waitFor();
  a.equal(await q('[data-doc] article').count(),0);
  await key('Escape');
  await p.evaluate(()=>{
    let fail=true;
    openMemoryWiki(async()=>{
      if(fail){fail=false;throw Error('모의 읽기 실패')}
      return {pages:[],indexed:true};
    },()=>false);
  });
  await q('.mw-grid .ums').filter({hasText:'모의 읽기 실패'}).waitFor();
  await act(q('.drw-foot [data-refresh]'));
  await q('.mw-grid .ums').filter({hasText:'저장한 Markdown 문서가 없습니다'}).waitFor();
  await key('Escape');
  await p.evaluate(()=>{
    const row={id:'참고.md',title:'검증',text:'# 검증\n\n## 다른 제목\n\n# 검증',out:[],back:[],
      changedSources:['source.md'],needsLearning:true};
    openMemoryWiki(async()=>({pages:[row],indexed:true}),text=>{
      window.evidence=text;
      return false;
    });
  });
  const article=q('.shared-reading');
  await article.waitFor();
  a.deepEqual(await article.locator('h2:visible,h3:visible').allTextContents(),['다른 제목','검증']);
  a.equal(await q('[data-doc] .badge.warn').count(),2);
  await act(button('근거 추가 · 전달 전 검토'));
  await button('12,000자를 넘습니다. 기존 내용을 줄여 주세요.').waitFor();
  a.match(await p.evaluate(()=>window.evidence),/출처: \[\[참고\]\]/);
  await key('Escape');
  a.ok((await list()).pages.length>50);
  console.log('PASS project draft and citation, stale binding, failed read, retry and empty state');
};
