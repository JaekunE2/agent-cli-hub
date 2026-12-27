'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function fixture(t){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-summary-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const db=require('../projects')(path.join(cwd,'db.json'));
  const make=name=>db.save({name,cwd,goal:'goal',termIds:[],tasks:[
    {id:'x',title:'task',detail:'details '+name,stage:'planned',termId:'',after:[]}]});
  const a=make('A'),b=make('B');
  const chat={id:'1',title:'header',messages:[{role:'assistant',text:'body private'}]};
  db.saveSubChat(a.id,'x',chat);
  return {a,b,db,chat};
}

test('compact board loads only selected cards, retains navigation and keeps the cache immutable',t=>{
  const {a,b,db}=fixture(t);
  const pair={projectId:b.id,taskId:'x',sessionId:'s',agent:'codex'};
  const result=db.board([pair],null,a.id);
  const other=result.find(p=>p.id===b.id);
  assert.deepEqual(other.sessionIds,['s']);
  assert.equal(other.summaryOnly,true);
  assert.throws(()=>db.save(other),/상세/);
  assert.doesNotMatch(JSON.stringify(result),/body private|details B/);
  const selected=result.find(p=>p.id===a.id);
  assert.equal(selected.subChats.x[0].unloaded,true);
  selected.tasks[0].detail='bad';
  assert.equal(db.getProject(a.id).tasks[0].detail,'details A');
  assert.match(JSON.stringify(db.board([])),/body private/);
});

test('card detail and revision change independently from other cards',t=>{
  const {a,b,db,chat}=fixture(t);
  const tag=()=>db.chatTag(a.id,'x','',null);
  const first=tag();
  db.listSubChats(a.id,'x')[0].messages[0].text='bad';
  assert.equal(db.listSubChats(a.id,'x')[0].messages[0].text,'body private');
  db.saveSubChat(b.id,'x',chat);
  assert.equal(tag(),first);
  db.saveSubChat(a.id,'x',{...chat,title:'new'});
  assert.notEqual(tag(),first);
  assert.notEqual(tag(),db.chatTag(a.id,'x','',{stage:'testing'}));
});
