'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {editPage,pagesOf}=require('../session-wiki');
const {wikiExtras}=require('../wiki-recovery');

test('restore handles stale undo, moved parents, duplicate titles and purge',()=>{
  const group={};
  const add=(title,parent='home')=>{
    const [status,id]=editPage(group,{action:'save',title,parent,format:'html',body:'<b>draft</b>'});
    assert.equal(status,200);
    return pagesOf(group).find(p=>p.id===id);
  };
  const parent=add('First');
  let p=add('Spec',parent.id);
  for(let i=0;i<7;i++){
    assert.equal(editPage(group,{...p,action:'save',body:String(i)})[0],200);
    p=pagesOf(group).find(x=>x.id===p.id);
  }
  assert.equal(group.wikiVersions.length,5);
  assert.equal(group.wikiVersions[0].body,'5');
  assert.equal(editPage(group,{...p,action:'delete'})[0],200);
  const deleted=wikiExtras(group).trash[0];
  assert.ok(!('body' in deleted));
  assert.equal(editPage(group,{...parent,action:'delete'})[0],200);
  add('Spec');
  assert.equal(editPage(group,{...deleted,action:'restore'})[0],200);
  const restored=pagesOf(group).find(x=>x.id===p.id);
  assert.equal(restored.title,'Spec (2)');
  assert.equal(restored.parent,'home');
  assert.equal(restored.format,'html');
  assert.equal(restored.body,'6');
  assert.equal(editPage(group,{...p,action:'delete'})[0],409);
  assert.equal(editPage(group,{...restored,action:'delete'})[0],200);
  assert.equal(editPage(group,{...deleted,action:'purge'})[0],409);
  assert.equal(editPage(group,{...wikiExtras(group).trash[0],action:'purge'})[0],200);
  assert.equal(group.wikiVersions.length,0);
  assert.equal(editPage(group,{...deleted,action:'restore'})[0],404);
  assert.equal(editPage(group,{...parent,action:'save',id:'',format:'unsupported'})[0],400);
});
