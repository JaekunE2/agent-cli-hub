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
  const code=[
    'const label=process.env.CLAUDE_CODE_OAUTH_TOKEN===\'mock-profile-secret\'?\'alternate\':\'default\';',
    "require('node:fs').appendFileSync('switch.log',label+'\\n');",
    "process.stdout.write('> ');setTimeout(()=>{},4500);"
  ].join('');
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\n"'+process.execPath+'" -e "'+code+'"\r\n');
};
