'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
module.exports=(dir,id)=>{
  const root=path.join(dir,'.gemini','antigravity'),dbPath=path.join(root,'conversation_summaries.db');
  const files=['conversations/KEY.db','conversations/KEY.db-wal','conversations/KEY.db-shm',
    'conversations/KEY.pb','annotations/KEY.pbtxt','chapter_titles/KEY.pb'];
  const target=id(6),keep=id(9);
  const item=(name,key)=>path.join(root,name.replace('KEY',key));
  for(const name of files)for(const key of [target,keep]){
    fs.mkdirSync(path.dirname(item(name,key)),{recursive:true});
    fs.writeFileSync(item(name,key),'fixture');
  }
  const db=new DatabaseSync(dbPath);
  const tables=['conversation_summaries','conversation_parents','conversations_fts'];
  try{
    for(const t of tables){
      db.exec('CREATE TABLE '+t+'(conversation_id TEXT,parent_id TEXT)');
      const insert=db.prepare('INSERT INTO '+t+' VALUES(?,?)');
      insert.run(target,null);insert.run(keep,null);
      if(t==='conversation_parents')insert.run(keep,target);
    }
  }finally{db.close()}
  return ()=>{
    for(const name of files){
      a.ok(!fs.existsSync(item(name,target)));
      a.equal(fs.readFileSync(item(name,keep),'utf8'),'fixture');
    }
    const check=new DatabaseSync(dbPath,{readOnly:true});
    try{
      for(const t of tables)a.deepEqual(check.prepare('SELECT * FROM '+t).all().map(r=>r.conversation_id),[keep]);
    }finally{check.close()}
    console.log('PASS AGY auxiliary file cleanup, index transaction and sibling preservation');
  };
};
