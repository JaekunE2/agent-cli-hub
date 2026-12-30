'use strict';
const fs=require('node:fs'),{randomUUID}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {DatabaseSync}=require('node:sqlite');

const [one,multi,ide,bad,auto]=Array.from({length:5},()=>randomUUID());
const root=dir=>dir+'/.gemini/antigravity-cli';
const file=dir=>root(dir)+'/conversation_summaries.db';
exports.seed=({dir,work})=>{
  require('./native-lifecycle-agy-quota.cjs').seed(dir);
  require('./native-lifecycle-job-events.cjs').seed(dir,work);
  require('./native-lifecycle-setup.cjs').cli(dir,'agy','reopen.log',5000);
  require('./native-lifecycle-agy-service.cjs').seed(dir);
  fs.mkdirSync(root(dir)+'/conversations',{recursive:true});
  const db=new DatabaseSync(file(dir));
  try{
    db.exec('CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY,title TEXT,workspace_uris TEXT)');
    const add=db.prepare('INSERT INTO conversation_summaries VALUES(?,?,?)');
    for(const id of [one,multi,ide,bad,auto]){
      const folder=root(dir)+'/brain/'+id+'/.system_generated/logs';
      fs.mkdirSync(folder,{recursive:true});
      const rows=[{type:'USER_INPUT',content:'<USER_REQUEST>@['+dir+'] wrong dir</USER_REQUEST>'}];
      if(id===auto)rows.unshift({type:'SYSTEM_MESSAGE',content:'sender=parent'});
      fs.writeFileSync(folder+'/transcript_full.jsonl',rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
      add.run(id,id===one?'작업 폴더':'other',JSON.stringify([pathToFileURL(work).href,
        ...(id===multi?[pathToFileURL(dir).href]:id===bad?['file://untrusted-host/path']:[])]));
      if(id!==ide)fs.writeFileSync(root(dir)+'/conversations/'+id+'.db','fixture');
    }
    require('./native-lifecycle-agy-jobs.cjs').seed(db,one,auto);
  }finally{db.close()}
};
exports.check=args=>require('./native-lifecycle-agy-cases.cjs')({...args,one,multi,ide,bad,auto,root,file});
