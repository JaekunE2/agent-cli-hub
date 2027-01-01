'use strict';
const fs=require('node:fs');
module.exports=({dir,work,sid,alt})=>{
  fs.mkdirSync(dir+'/.claude/projects/test',{recursive:true});
  for(const id of [sid,alt]){
    const msg=type=>JSON.stringify({type,cwd:work,sessionId:id,message:{content:[{type:'text',text:'fixture'}]}});
    fs.writeFileSync(dir+'/.claude/projects/test/'+id+'.jsonl',msg('user')+'\n'+msg('assistant')+'\n');
  }
  fs.mkdirSync(dir+'/ai-usage');
  fs.writeFileSync(dir+'/ai-usage/accounts.json',JSON.stringify({accounts:[
    ...require('./native-session-switch-profile.cjs').seed(dir,work),
    {id:'backup',type:'claude-token',label:'alternate',token:'mock-profile-secret'}
  ]}));
  const meta={cmd:'claude.exe',agent:'claude',spawnedAt:10,sessionId:sid,cwd:work,hibernation:{sessionId:sid}};
  fs.writeFileSync(dir+'/terms-state-0.json',JSON.stringify({termSeq:120,savedAt:new Date().toISOString(),
    terms:[{id:'120',sessionId:sid,meta}]}));
  const env={...process.env,SWITCH_CLI:dir+'/claude.exe',SWITCH_SOURCE:require('node:path').join(__dirname,'native-session-switch-stub.cs')};
  require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    '$ErrorActionPreference="Stop";Add-Type -Path $env:SWITCH_SOURCE -OutputAssembly $env:SWITCH_CLI -OutputType ConsoleApplication'],
    {env,windowsHide:true});
  fs.copyFileSync(dir+'/claude.exe',dir+'/codex.exe');
};
