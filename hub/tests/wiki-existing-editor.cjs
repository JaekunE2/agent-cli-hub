'use strict';
const a=require('node:assert/strict');
module.exports=async({p,api,fit,width})=>{
  const key=k=>p.keyboard.press(k);
  for(const project of [false,true]){
    const topic=project?'프로젝트 위키':'그룹 위키',route=project?'project-wiki?id=demo':'session-groups/wiki?id=team';
    const open=async()=>{
      await p.evaluate(async project=>{
        (await import('/group-wiki.js')).showWiki({id:project?'demo':'team',name:'테스트'},document.body,project);
      },project);
      await p.locator('[data-note-mode]').waitFor();
    };
    const panel=p.locator('.drw-panel').filter({has:p.locator('.wiki-layout')});
    const article=panel.locator('article.group-note-preview'),field=panel.locator('.wk-editor textarea');
    await open();
    a.match(await article.innerText(),/빌드 후 검증/);
    a.equal(await article.locator('.wiki-related button').count(),0);
    await fit();
    await panel.locator('[data-note-mode]').press('Enter');
    const before=await field.inputValue();
    await field.fill('');
    await field.press('/');
    await p.locator('.wk-menu input').waitFor();
    await key('ArrowDown');await key('Escape');
    await p.locator('.wk-menu').waitFor({state:'detached'});
    await panel.locator('[data-insert]').click();
    await p.locator('.wk-menu input').fill('빈 문서 서식');
    await key('Enter');
    await p.getByRole('button',{name:'회의록',exact:true}).click();
    a.match(await field.inputValue(),/참석자/);
    const edit=before+'\n\n## 회의 결과 '+width+'\n\n- [ ] 점검 '+width;
    await field.fill(edit);
    await key('Tab');
    a.ok(await panel.evaluate(el=>el.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')));
    await panel.locator('[data-note-mode]').click();
    await p.locator('.hub-confirm [value=cancel]').click();
    a.equal(await field.inputValue(),edit);
    await panel.locator('[data-preview]').click();
    await panel.locator('.wiki-preview .wk-check').last().click();
    await panel.locator('[data-preview]').click();
    await fit();
    await field.press('Control+s');
    await panel.getByText('저장됨',{exact:true}).waitFor();
    const expected=edit.replace('- [ ]','- [x]');
    a.equal((await api(route+'&view=page&page=home')).page.body,expected);
    await key('Escape');await panel.waitFor({state:'detached'});
    await open();
    a.ok((await article.innerText()).includes('회의 결과 '+width));
    await key('Escape');await panel.waitFor({state:'detached'});
    console.log('PASS',topic,'read, template, checklist, save and reopen',width);
  }
};
