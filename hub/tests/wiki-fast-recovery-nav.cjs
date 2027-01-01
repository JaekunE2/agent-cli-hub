'use strict';
const a=require('node:assert/strict');
module.exports=async({p,q,width,reads})=>{
  const button=q('#bar [data-session-wiki]'),input=q('[data-chat-prompt]');
  const close=async()=>{
    await p.keyboard.press('Escape');
    await q('.wiki-layout').waitFor({state:'detached'});
    a.equal(await input.inputValue(),'초안');
  };
  await button.waitFor();
  if(width===320)await p.evaluate(()=>applyStyle('sakuga'));
  a.equal(await button.getAttribute('aria-label'),'개발 · 그룹 위키');
  await input.fill('초안');
  await input.blur();
  const box=await button.boundingBox();
  a.ok(box.x>=0&&box.x+box.width<=width&&(width===1280||box.width>=44&&box.height>=44));
  a.deepEqual(reads,[]);
  const index=p.waitForResponse(r=>r.url().includes('/session-groups/wiki?id=team&view=index'));
  if(width===320)await button.tap();
  else await button.press('Enter');
  const response=await index;
  const {pages}=await response.json();
  a.equal(pages.length,3);
  a.deepEqual(pages.filter(x=>'body' in x).map(x=>x.id),['home']);
  a.ok((await response.body()).length<1000);
  await q('.group-note-preview').waitFor();
  a.deepEqual(reads,['index']);
  await close();
  if(width===320){
    await p.setViewportSize({width,height:400});
    await input.focus();
    await q('[data-chat-tools]').tap();
    await p.getByRole('menuitem',{name:'그룹 위키'}).tap();
    await q('.wiki-layout details[open]').waitFor();
    await q('.wiki-layout input').fill('needle');
    await q('.wiki-layout nav').getByText('First').tap();
    await q('.wiki-layout details:not([open])').waitFor();
    await q('.wiki-related').getByText('Second').tap();
    await q('article .wiki-link').tap();
    await q('.group-note-preview').getByText('needle').waitFor();
    a.deepEqual(reads,['index','index','search','page','page']);
    await close();
    await p.evaluate(()=>{
      state.sessionGroups.groups[0].hasNote=false;
      renderSide();
    });
    await button.waitFor({state:'hidden'});
    await p.evaluate(()=>{
      state.sessionGroups.groups[0].hasNote=true;
      state.sessionGroups.assignments={'term:99':'team'};
      state.terms=[{id:1,sessionId:state.sel.id,windowParent:{termId:'99'}}];
      renderSide();
    });
    await button.waitFor();
    await p.evaluate(()=>{state.sessionGroups.assignments={};renderSide()});
    await button.waitFor({state:'hidden'});
  }
  await input.clear();
};
module.exports.screen=async({p,q},sessionId)=>{
  await p.route(/\/api\/(term\/seen|session\/subagents)\b/,r=>r.fulfill({json:{ok:true,items:[]}}));
  await p.evaluate(sessionId=>{
    state.terms=[{id:42,sessionId,agent:'codex',title:'QA',startedAt:1,exited:null}];
    select({kind:'term',id:'42'},'screen',true);
  },sessionId);
  await q('#bar [data-session-wiki]').tap();
  await q('.group-note-preview').getByText('Mobile edit',{exact:true}).waitFor();
  await p.keyboard.press('Escape');
  await q('.wiki-layout').waitFor({state:'detached'});
};
