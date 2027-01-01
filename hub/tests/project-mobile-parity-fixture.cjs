'use strict';
const fs=require('node:fs');
module.exports=dir=>{
  const cwd=dir+'/work';
  fs.mkdirSync(cwd);
  const mock=fs.readFileSync(require.resolve('../../scripts/native-structured-app-server.cjs'),'utf8');
  const hold=`
    const fs=require('node:fs'),calls=__dirname+'/requests';
    fs.appendFileSync(calls,JSON.stringify(p.input[0].text)+'\\n');
    const n=fs.readFileSync(calls,'utf8').trim().split('\\n').length;
    const finish=()=>{
      event('item/completed',{item:{type:'agentMessage',text:'Answer '+n}});
      done('completed');
    };
    if(n===1){
      event('item/agentMessage/delta',{delta:'Answer'});
      let ticks=0;
      const timer=setInterval(()=>{
        if(!fs.existsSync(__dirname+'/release')&&++ticks<800)return;
        clearInterval(timer);
        finish();
      },40);
    }else finish();
    return;`;
  fs.writeFileSync(dir+'/rpc.cjs',mock.replace("if(model==='demo-final'||model==='demo-stale'){","$&"+hold));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif not "%1"=="app-server" exit /b 1\r\n"'+process.execPath+'" "%~dp0rpc.cjs"\r\n');
  const project={id:'mobile',name:'Mobile',goal:'Direct fixture',cwd,agent:'codex',model:'demo-final',
    effort:'high',termIds:[],tasks:['empty','main','error'].map(id=>({id,title:id,termId:'',stage:'planned',after:[]}))};
  const msg=(text,n=0)=>({text,ts:new Date(1700000000000+n).toISOString(),role:'assistant'});
  const chat=(id,messages)=>({id,title:id,agent:'codex',sessionId:'',messages});
  const lost='d'.repeat(32);
  const main=[chat('Previous',Array.from({length:24},(_,i)=>msg('Previous reply '+i,i)))];
  const error=[chat('Failed',[{...msg('Direct fixture failure'),role:'user'},{...msg('CLI failure',1),error:'CLI failure'}]),
    chat('Unconfirmed',[{...msg('Result pending'),role:'user',turn:{id:lost,state:'running'}}])];
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[project],links:{mobile:{
    subChatReceipts:{error:{[lost]:{chatId:'Unconfirmed',state:'running'}}},subChats:{main,error}
  }}}));
  return {release:()=>fs.writeFileSync(dir+'/release','ok'),calls:()=>fs.existsSync(dir+'/requests')?
    fs.readFileSync(dir+'/requests','utf8').trim().split('\n').map(JSON.parse):[]};
};
