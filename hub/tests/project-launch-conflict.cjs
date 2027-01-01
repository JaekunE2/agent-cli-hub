'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const msg='다른 곳에서 변경했습니다. 최신 내용을 다시 열어 주세요.';
const key='[data-task=pick] [data-start-task=pick]';
require('./phase-fixture.cjs')(dir=>{
  const tasks=[{id:'pick',title:'모델 선택',stage:'planned',agent:'codex',serviceTier:'fast',after:[],writePaths:[]}];
  const project={id:'demo',name:'QA',cwd:dir,agent:'codex',autoModel:true,tasks,termIds:[],revision:1};
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[project]}));
},async({open,server})=>{
  const read=async()=>(await (await server.api('projects')).json()).projects[0];
  const before=await read();
  for(const w of [1280,390]){
    const p=await open(w,null,w===390);
    await p.route('**/api/projects/start*',route=>route.abort());
    await p.evaluate(msg=>{
      const fetch=window.fetch;
      window.attempts=[];
      window.fetch=(url,o)=>{
        if(new URL(url,location.href).pathname!=='/api/projects/start')return fetch(url,o);
        attempts.push(JSON.parse(o.body));
        return new Promise(resolve=>{
          window.failStart=()=>resolve(Response.json({ok:false,error:msg},{status:409}));
        });
      };
      return openProject('demo','board');
    },msg);
    const btn=p.locator(key).first();
    for(let i=1;i<=2;i++){
      if(w===390)await btn.tap();else await btn.press('Enter');
      await p.waitForFunction(([key,i])=>attempts.length===i&&document.querySelector(key)?.disabled,[key,i]);
      const reloaded=p.waitForRequest(r=>r.method()==='GET'&&new URL(r.url()).pathname.startsWith('/api/projects'));
      await p.evaluate(()=>failStart());
      await p.getByText(msg,{exact:true}).first().waitFor();
      await reloaded;
      await p.waitForFunction(key=>document.querySelector(key)?.disabled===false,key);
      a.deepEqual(await p.evaluate(()=>attempts),Array.from({length:i},()=>({projectId:'demo',taskId:'pick'})));
      a.deepEqual(await read(),before);
    }
    await p.close();
    console.log('PASS guarded project start, conflict and explicit retry',w);
  }
}).catch(e=>{console.error(e.name,e.stack?.match(/project-launch-conflict\.cjs:\d+/)?.[0]);process.exitCode=1});
