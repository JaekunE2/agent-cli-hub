'use strict';
const fs=require('node:fs'),path=require('node:path');
const rows=require('./w1-visual-internal-data.cjs');
module.exports=dir=>{
  const agy=dir+'/.gemini/antigravity';
  const ids={},labels={};
  fs.mkdirSync(agy,{recursive:true});
  const db=new (require('node:sqlite').DatabaseSync)(agy+'/conversation_summaries.db');
  db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,workspace_uris TEXT)');
  const add=db.prepare('INSERT INTO conversation_summaries VALUES(?,?,?)');
  try{
    for(const {agent,firstPrompt:text='sample',sessionId:name,title='',cwd=''} of rows){
      if(agent==='local')continue;
      const sid=require('node:crypto').randomUUID();
      ids[name]=sid;labels[sid]=name;
      const save=(file,lines)=>{
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fs.writeFileSync(file,lines.map(line=>JSON.stringify(line)).join('\n')+'\n');
      };
      if(agent==='codex')save(dir+'/.codex/sessions/rollout-'+sid+'.jsonl',[
        {type:'session_meta',payload:{id:sid,cwd,source:'cli'}},
        {type:'response_item',payload:{type:'message',role:'user',content:text}}
      ]);
      if(agent==='claude')save(dir+'/.claude/projects/sample/'+sid+'.jsonl',[{type:'user',cwd,message:{content:text}}]);
      if(agent==='agy'){
        save(agy+'/brain/'+sid+'/.system_generated/logs/transcript.jsonl',[
          {type:'USER_INPUT',content:'<USER_REQUEST>'+text+'</USER_REQUEST>'}]);
        add.run(sid,title,JSON.stringify(cwd?[require('node:url').pathToFileURL(cwd).href]:[]));
      }
    }
  }finally{db.close()}
  return {ids,labels};
};
