'use strict';
process.env.ACH_LANG='en';
const a=require('node:assert/strict'),fixture=require('./wiki-components-fixture.cjs');

require('./phase-fixture.cjs')(fixture.seed,async({open,post,server})=>{
  for(const width of [390,1280]){
    const p=await open(width,null,width===390);
    const q=s=>p.locator(s).first(),click=s=>q(s).click(),esc=()=>p.keyboard.press('Escape');
    const project=width===390,id=project?'demo':'team';
    const url=(project?'project-wiki':'session-groups/wiki')+'?id='+id;
    const home=async()=>(await (await server.api(url)).json()).pages[0];
    const body=await fixture.body(p)+'\n\n저장 · 삭제됨';
    a.equal((await post(url,{action:'save',id:'home',updatedAt:(await home()).updatedAt,body})).status,200);
    const show=async()=>{
      await p.evaluate(async({id,project})=>{
        (await import('/group-wiki.js')).showWiki({id,name:'QA'},document.body,project);
      },{id,project});
      await q('[data-note-mode]').waitFor();
      a.equal(await q('.wiki-heading h2').innerText(),'Start page');
    };
    const check=async root=>{
      const kinds=await q(root).locator('[data-kind]').evaluateAll(rows=>rows.map(n=>n.dataset.kind));
      a.deepEqual(kinds,['토글','안내','카드','탭','단','차트','수식','연결','목차']);
      for(const sel of ['details summary','[data-kind=카드] strong','[data-kind=단]>div','meter','math','[data-kind=연결] button','[data-kind=목차] button']){
        a.ok(await q(root+' '+sel).isVisible(),sel);
      }
      await click(root+' [data-kind=탭] button:last-of-type');
      a.equal(await q(root+' [data-kind=탭] p').innerText(),'점검 완료');
      a.equal(await q(root+' [data-kind=안내]').innerText(),'검증이 끝나면 배포합니다.');
      a.match(await q(root+' .codeblk pre').innerText(),/\/\/ 검토/);
    };
    await show();
    a.equal(await q('html').getAttribute('lang'),'en');
    a.equal(await q('[data-list=recent]').textContent(),'Recent');
    if(project)a.equal(await q('.wiki-layout details details summary').textContent(),'Export wiki');
    await check('.group-note-preview');
    await click('[data-history]');
    a.equal(await q('.wiki-record strong').innerText(),'Start page');
    await esc();
    await click('[data-note-mode]');
    const field=q('textarea.group-note-editor');
    a.equal(await field.inputValue(),body);
    await click('[data-insert]');
    await click('.wk-items button:last-child');
    a.doesNotMatch(await q('.wk-menu').innerText(),/[가-힣]/);
    await esc();
    const next=body+'\n\n편집';
    await field.fill(next);
    await click('[data-preview]');
    await check('.wiki-preview');
    await esc();
    await q('.wiki-layout').waitFor({state:'detached'});
    await show();
    a.equal(await q('[data-draft]').innerText(),'Draft · Start page');
    await click('[data-draft]');
    a.equal(await field.inputValue(),next);
    await click('[data-note-save]');
    await q('[data-add]').waitFor();
    const saved=await home();
    a.equal(saved.title,'시작 문서');
    a.equal(saved.body,next);
    await check('.group-note-preview');
    await click('[data-add]');
    await q('[data-title]').fill('저장');
    await field.fill('[[시작 문서]]');
    await click('[data-note-save]');
    await q('[data-delete]').waitFor();
    a.equal(await q('.wiki-heading h2').innerText(),'저장');
    a.equal(await q('.wiki-link').getAttribute('data-page'),'home');
    await click('[data-delete]');
    a.match(await q('.hub-confirm').innerText(),/move to the trash/);
    await click('.hub-confirm [value=ok]');
    await q('[data-undo-delete]').waitFor();
    a.equal(await q('.group-note-status').innerText(),'Deleted');
    await q('[data-undo-delete]').press('Control+k');
    await click('[data-bin]');
    a.equal(await q('[data-restore]').innerText(),'Restore');
    await click('[data-restore]');
    await q('[data-delete]').waitFor();
    a.equal(await q('.wiki-heading h2').innerText(),'저장');
    a.ok(await q('.wiki-layout').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    console.log('PASS English',width,'9 widgets, drafts, history, links, trash, restore');
  }
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-english-browser\.cjs:\d+/)?.[0]);process.exitCode=1});
