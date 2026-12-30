'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=home=>home+'/.gemini/antigravity-cli';
const file=(dir,id)=>root(dir)+'/brain/'+id+'/.system_generated/logs';
if(require.main===module){
  const dir=__dirname,id=process.argv.at(-1),base=file(dir,id);
  const mode=fs.readFileSync(base+'/mode','utf8');
  const log=ev=>fs.appendFileSync(base+'/transcript_full.jsonl',
    JSON.stringify({...ev,created_at:new Date().toISOString()})+'\n');
  const out=s=>process.stdout.write('\x1b[2J\x1b[H'+s);
  let input='',attempts=0;
  process.stdin.setRawMode(true);
  process.stdin.on('data',buf=>{
    input+=buf.toString();
    if(!input.includes('\r'))return;
    const tag=input.match(/\[Hub SMART ([a-f0-9]{24})\]/)?.[1];
    input='';
    if(!tag)return;
    fs.appendFileSync(base+'/sent',tag+'\n');
    log({type:'USER_INPUT',content:'<USER_REQUEST>test [Hub SMART '+tag+']</USER_REQUEST>'});
    const report='[[HUB_PROGRESS|'+tag+'|35|[Build] checking]]';
    log({type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',step_index:++attempts,tool_calls:[],
      content:report+(mode==='reply'?'\nHere is the result':'')});
    setTimeout(()=>out(({draft:'> draft',waiting:'Allow once?\r\n>',busy:'Esc to interrupt\r\n>'})[mode]||'> '),60);
  });
  out('> ');
  setTimeout(()=>process.exit(0),8500);
}
exports.file=file;
exports.seed=(dir,work,items)=>{
  const home=root(dir);
  fs.mkdirSync(home+'/conversations',{recursive:true});
  const db=new (require('node:sqlite').DatabaseSync)(home+'/conversation_summaries.db');
  db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT,workspace_uris TEXT)');
  for(const [mode,id] of items){
    const base=file(dir,id);
    fs.mkdirSync(base,{recursive:true});
    fs.writeFileSync(base+'/mode',mode);
    fs.writeFileSync(base+'/transcript_full.jsonl','{"type":"USER_INPUT","content":"seed"}\n');
    fs.writeFileSync(home+'/conversations/'+id+'.db','fixture');
    db.prepare('INSERT INTO conversation_summaries VALUES(?,?,?)').run(id,mode,
      JSON.stringify([require('node:url').pathToFileURL(work).href]));
  }
  db.close();
  fs.copyFileSync(__filename,path.join(dir,'stub.cjs'));
  fs.writeFileSync(path.join(dir,'agy.cmd'),'@echo off\r\n"'+process.execPath+'" "'+path.join(dir,'stub.cjs')+'" %* 2> agy-errors-%ACH_TERM_ID%.log\r\n');
};
