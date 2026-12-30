'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,card,post})=>{
  const mock=fs.readFileSync(path.join(__dirname,'native-structured-app-server.cjs'),'utf8');
  fs.writeFileSync(dir+'/rpc.cjs',mock.replace("if(method==='turn/start'){",
    "$& require('node:fs').appendFileSync(__dirname+'/prompt.jsonl',JSON.stringify(p.input[0].text)+'\\n');"));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif not "%1"=="app-server" exit /b 1\r\n"'+process.execPath+'" "%~dp0rpc.cjs"\r\n');
  fs.writeFileSync(work+'/notes.txt','selected-snapshot');
  fs.writeFileSync(work+'/.env','private-setting');
  fs.writeFileSync(work+'/other.txt','off-scope-note');
  const {project}=await post('',{name:'fixture',cwd:work,agent:'codex',goal:'verify-context',termIds:[],
    tasks:[card('a',{role:'dev',writePaths:['notes.txt']})]});
  const refs=dir+'/data/project-refs/'+project.id;
  fs.mkdirSync(refs,{recursive:true});
  fs.writeFileSync(refs+'/manual.txt','index-only-value');
  const q={projectId:project.id,taskId:'a'};
  const user={...q,agent:'codex',model:'demo-final',effort:'high',prompt:'Direct fixture @notes.txt @other.txt @.env'};
  const {chat}=await post('/task-chat',user);
  a.equal(chat.messages.at(-1).text,'final only');
  const {chat:fork}=await post('/task-chat',{...q,chatId:chat.id,branchFrom:{index:0,ts:chat.messages[0].ts,isolated:true}});
  a(!fs.existsSync(fork.cwd+'/.env'));
  fs.writeFileSync(work+'/notes.txt','changed-source');
  const body={...user,chatId:fork.id,requestId:'a'.repeat(32)};
  await post('/task-chat',body);
  await post('/task-chat',body);
  const turns=fs.readFileSync(dir+'/prompt.jsonl','utf8').trim().split('\n').map(JSON.parse);
  a.equal(turns.length,2);
  for(const s of turns){
    for(const k of ['verify-context','selected-snapshot','manual.txt','역할 ·'])a(s.includes(k),k);
    a.doesNotMatch(s,/changed-source|off-scope-note|private-setting|index-only-value/);
  }
  a.doesNotMatch(fs.readFileSync(dir+'/data/projects.json','utf8'),/selected-snapshot|off-scope-note/);
  console.log('project task side-chat context, scoped read, duplicate receipt and isolated original passed');
};
