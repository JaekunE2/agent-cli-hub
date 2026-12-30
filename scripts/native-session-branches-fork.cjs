'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
module.exports=async({sid,cid,source,file,dir,api,show,sub})=>{
  const before=fs.readFileSync(source(dir),'utf8'),original=fs.readFileSync(file(dir,cid),'utf8');
  const fork=await api('fork',{id:sid,atIndex:1,targetAgent:'claude',isolateFiles:true});
  a.equal(fork.native,true);a.notEqual(fork.childSessionId,sid);a.equal(fork.term.sessionId,fork.childSessionId);
  a.ok(fork.term.cwd.includes('.hub-worktrees'));
  a.equal(fs.readFileSync(path.join(fork.term.cwd,'note.md'),'utf8'),'local changes');
  const chat=await show(fork.childSessionId);
  a.equal(chat.lineage.parent.parentSessionId,sid);
  a.deepEqual(chat.messages.map(m=>m.text),['updated','reply']);
  a.equal(chat.cwd,fork.term.cwd);
  const assignment=JSON.parse(fs.readFileSync(dir+'/session-groups.json')).assignments;
  a.equal(assignment['sid:'+fork.childSessionId],assignment['sid:'+sid]);
  await api('edit',{id:fork.childSessionId,mode:'save',atIndex:0,text:'live edit'},409);
  const {DatabaseSync}=require('node:sqlite');
  const dbPath=path.join(dir,'.codex','state_1.sqlite');
  const seedDb=new DatabaseSync(dbPath);
  try{
    seedDb.exec('CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, rollout_path TEXT NOT NULL, cwd TEXT, title TEXT, created_at INTEGER, updated_at INTEGER)');
  }finally{seedDb.close()}
  const codex=await api('fork',{id:cid,atIndex:0,targetAgent:'codex'});
  a.equal(codex.term.cwd,sub);
  const child=await show(codex.childSessionId);
  a.deepEqual(child.messages.map(m=>m.text),['changed']);
  const checkDb=new DatabaseSync(dbPath);
  let row;
  try{
    row=checkDb.prepare('SELECT id, rollout_path, cwd, title, created_at, updated_at FROM threads WHERE id = ?').get(codex.childSessionId);
  }finally{checkDb.close()}
  a.ok(row,'forked codex child inserted into threads');
  a.equal(row.id,codex.childSessionId);
  a.ok(row.rollout_path.endsWith(codex.childSessionId+'.jsonl'));
  a.ok(fs.existsSync(row.rollout_path));
  a.equal(row.cwd,sub);
  a.ok(row.created_at>0&&row.updated_at>0);
  if(row.title){
    const idxFile=path.join(dir,'.codex','session_index.jsonl');
    a.ok(fs.existsSync(idxFile),'session_index.jsonl created');
    const entries=fs.readFileSync(idxFile,'utf8').trim().split('\n').map(l=>JSON.parse(l));
    const entry=entries.find(e=>e.id===codex.childSessionId);
    a.ok(entry,'forked codex child appended to session_index.jsonl');
    a.equal(entry.thread_name,row.title);
    a.equal(typeof entry.updated_at,'string');
  }
  const latest=await api('fork',{id:cid,atIndex:1,targetAgent:'codex'});
  a.equal(latest.native,true);
  a.equal(latest.childSessionId,null);
  const edit=await api('edit',{id:sid,atIndex:2,text:'replacement',mode:'fork-edit'});
  a.ok(edit.term.id);a.equal(edit.deliveryError,undefined);
  a.deepEqual((await show(edit.childSessionId)).messages.map(m=>m.text),['updated','reply']);
  a.equal(fs.readFileSync(source(dir),'utf8'),before);
  a.equal(fs.readFileSync(file(dir,cid),'utf8'),original);
  console.log('PASS controlled branch cut, tracked files, parent/group linkage, live edit guard and untouched original');
};
