'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
const dir=path.resolve('hub/public');
const part=(file,start,end)=>{
  const text=fs.readFileSync(path.join(dir,file+'.js'),'utf8');
  const from=text.indexOf('function '+start+'('),to=text.indexOf(end,from);
  a(from>=0&&to>from);return text.slice(from,to);
};
async function run(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',route=>route.abort());
    p.setDefaultTimeout(3500);
    for(const f of ['styles','components','mobile-layout']){
      await p.addStyleTag({path:path.join(dir,f+'.css')})
    }
    await p.evaluate(()=>Object.assign(window,{
      agentIcon:()=>'',ICO:{},GOAL_KO:{},state:{live:[],recent:[],features:{}},calls:[],
      readSavedCliDefaults:()=>({}),terminalShellChoices:[['cmd','CMD']],esc:String,$:(s,d=document)=>d.querySelector(s),
      api:async(path,{body}={})=>{
        if(body)calls.push({path,body});
        if(path.endsWith('/hosts'))return {nativeRemote:true,hosts:[{id:'test',name:'Test',remoteDir:'/home/test'}]};
        if(path.endsWith('/probe'))return {ok:true,clis:{codex:'ok',tmux:'ok'}};
        return {id:'3'};
      },refreshOverview:async()=>{},select(){},toast(){},viewStructuredChat(){}
    })&&true);
    const code=part('usage-ui','openDrawer','window.openDrawer =')+
      part('app','openNewTermDrawer','// ---------- Sidebar')+
      part('switch-gpu-ui','openGpuServerDrawer','async function mountOperatorSettings');
    await p.addScriptTag({content:code});
    for(const width of [360,1280]){
      await p.setViewportSize({width,height:740});
      await require('./native-remote-ui-check.cjs')(p);
    }
    await require('./native-remote-android-ui.cjs')(p);
    a.deepEqual(errors,[]);
    console.log('PASS remote UI 360/1280');
  }finally{await browser.close()}
}
module.exports=run;
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1});
