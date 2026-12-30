'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,app,api,write,run,done})=>{
  const root=path.join(dir,'ai-usage'),home=path.join(dir,'fake account');
  const db=path.join(root,'accounts.json'),keyPath=path.join(root,'fake.txt');
  const authPath=path.join(home,'auth.json');
  fs.mkdirSync(root,{recursive:true});fs.mkdirSync(home);
  const accounts=[{id:'profile',type:'codex',authPath},
    {id:'file',type:'gemini',keyPath},{id:'inline',type:'gemini',apiKey:'redact-me-sample'}];
  fs.writeFileSync(db,JSON.stringify({accounts}),{flag:'wx'});
  const settings=app.settings,env=app.env;
  app.settings=[{key:'CLI',type:'select',options:[{value:'codex'},{value:'agy'}]},
    {key:'ACCOUNT',type:'cli-account',cliSetting:'CLI'}];
  const configure=(CLI,ACCOUNT,cmd)=>{
    app.env={CLI,ACCOUNT};
    app.actions=[{kind:'command',id:'account',accountSetting:'ACCOUNT',cmd}];
    write();
  };
  const rejected=()=>api('/run',{actionId:'account'},400);
  const success=async()=>{
    const row=await done(await run('account'));
    a.equal(row.status,'ok');
    a.match(row.stdout,/저장하지 않습니다/);
    a.ok(!fs.readFileSync(dir+'/data/app-runs.json','utf8').includes('redact-me-sample'));
  };
  try{
    configure('codex','file','exit /b 7');await rejected();
    configure('codex','profile','if /i not "%CODEX_HOME%"=="'+home+'" exit /b 3');
    await rejected();
    fs.writeFileSync(authPath,'{}');
    await success();
    const cmd='if not "%HUB_APP_AGY_PROVIDER%"=="gemini" exit /b 4 & if not defined GOOGLE_API_KEY exit /b 5 & if not "%GOOGLE_API_KEY%"=="%GEMINI_API_KEY%" exit /b 6 & echo %GEMINI_API_KEY%';
    configure('agy','file',cmd);
    await rejected();
    fs.writeFileSync(keyPath,'redact-me-sample\n');
    await success();
    configure('agy','inline',cmd);
    await success();
    fs.writeFileSync(db,JSON.stringify({accounts:[...accounts,accounts[2]]}));
    await rejected();
    console.log('PASS isolated account selection, missing, mismatch, duplicate and private logs');
  }finally{
    app.settings=settings;app.env=env;
    fs.unlinkSync(db);
  }
};
