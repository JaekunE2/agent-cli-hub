'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
module.exports=async({dir,work,key,post,status,h})=>{
  a.ok(dir.includes('native-launch-')&&work.startsWith(dir));
  const calls=[];
  const server=http.createServer((req,res)=>{
    let raw='';
    req.setEncoding('utf8');
    req.on('data',s=>raw+=s).on('end',()=>{
      calls.push(JSON.parse(raw));
      const tasks=[{title:'로컬 설계',detail:'검토',kind:'plan',after:[],writePaths:[]}];
      if(raw.includes("leader-fixture")){
        const data=require("./native-project-leader.cjs").answer();
        if(raw.includes('revise-old')){
          data.tasks=[{...data.tasks[0],title:'기존 카드 수정',existingTaskId:'existing'}];
        }else if(raw.includes('new-release')){data.versionRequest='next';data.tasks=[];}
        return res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(data)}}]}));
      }
      if(!raw.includes('cancel-fixture'))
        res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({tasks})}}]}));
    });
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  try{
    const url='http://127.0.0.1:'+server.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'test-plan',url,models:['mock'],protocol:'openai'}]));
    const plan={agent:'local',serverId:'test-plan',model:'mock',effort:'high'};
    const draft={name:'local-plan',agent:'codex',cwd:work,goal:'예제 '+key,execution:{plan}};
    const result=await post('/plan',draft);
    a.equal(result.tasks[0].title,'로컬 설계');
    a.ok(!JSON.stringify(calls).includes(key));
    a.equal(calls[0].reasoning_effort,'high');
    a.equal(calls[0].model,'mock');
    const active=post('/plan',{...draft,goal:'cancel-fixture'},409);
    for(let i=0;i<80&&calls.length<2;i++)await new Promise(r=>setTimeout(r,25));
    a.equal(calls.length,2);
    a.equal((await status()).active,true);
    await post('/plan',draft,409);
    a.equal((await post('/plan/cancel',{name:draft.name})).cancelled,1);
    a.match((await active).error,/취소/);
    a.equal((await status()).active,false);
    if(process.argv.includes("--leader-check"))await require("./native-project-leader.cjs")({h,work,key,post,plan,calls});
  }finally{server.close();server.closeAllConnections()}
};
