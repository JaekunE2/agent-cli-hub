'use strict';
const a=require('node:assert/strict');
module.exports=async({p,field,fit,server,dir,en})=>{
  const support=(await(await server.api('schedules')).json()).capabilities;
  a.equal(support.sessionTargets,'live');
  await p.evaluate(({support,dir})=>{
    const original=state.terms;
    const term={id:'a',sessionId:'sid-1',title:'live',agent:'codex',exited:null,cwd:dir};
    state.terms=[term,{...term,id:'b',sessionId:'sid-2',exited:1},{...term,id:'c',sessionId:'sid-3',operator:true}];
    try{
      openScheduleForm({projects:[],capabilities:support.cli,support,defaults:{
        name:'기존 연결',prompt:'검토',target:{cwd:dir,sessionId:'gone',sessionLabel:'closed',cli:'codex'},
        trigger:{kind:'event',event:'agent',target:'gone'}
      }});
    }finally{state.terms=original}
  },{support,dir});
  const disabled=async n=>a.ok(await field(n).evaluate(x=>x.selectedOptions[0]?.disabled),n);
  await disabled('sessionPick');
  a.match(await p.locator('[data-sch-session-hint]').innerText(),en?/previous session is unavailable/:/이전 연결을 사용/);
  await disabled('eventSource');
  a.equal(await field('sessionPick').locator('optgroup option').count(),1);
  a.equal(await field('eventSource').locator('option:enabled').count(),2);
  a.ok(await field('eventType').locator('[value="error"]').isDisabled());
  for(const mode of ['queue','replace'])a.ok(await field('overlap').locator('[value="'+mode+'"]').isDisabled());
  a.ok(await field('verifyPath').isDisabled());
  await field('sessionPick').selectOption({index:1});
  a.ok(await field('accountId').isDisabled());
  a.ok(await field('cli').isDisabled());
  a.ok(await field('cwd').evaluate(x=>x.readOnly));
  await field('eventSource').selectOption('sid-1');
  await p.locator('[data-schedule-save]').click();
  await p.locator('[data-form-error]').filter({hasText:en?'other than the run target':'다른 세션'}).waitFor();
  await field('sessionPick').press('Home');
  await field('sessionPick').press('ArrowDown');
  a.ok(await field('cli').isDisabled());
  a.ok(await field('sessionPick').evaluate(el=>el.matches(':focus-visible')&&parseFloat(getComputedStyle(el).outlineWidth)>0));
  await p.keyboard.press('Tab');
  a.ok(await p.locator('.sch-editor :focus-visible').count());
  a.ok(await p.locator('.sch-editor').evaluate(fit));
  await p.keyboard.press('Escape');
  await p.locator('.sch-editor').waitFor({state:'detached'});
};
