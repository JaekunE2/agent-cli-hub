'use strict';
// Each example uses a fresh browser context and the synthetic local Hub.
const fs=require('node:fs'),a=require('node:assert/strict');
const {chromium}=require('playwright');
const [src,dst,pick='all']=process.argv.slice(2);
const cases=JSON.parse(fs.readFileSync(src,'utf8'));
const areas={settings:/^(?:설정|새 세션)/,wiki:/^위키 ·/,project:/^프로젝트 ·/,relay:/^AI Relay ·/};
const area=r=>Object.keys(areas).find(k=>areas[k].test(r.screen))||'main';
const batch=pick.match(/^([1-9]\d*)\/([1-9]\d*)$/);
if(batch)a(+batch[1]<=+batch[2]&&+batch[2]<=cases.length);
const keys=new Set(pick.split(','));
const selected=cases.filter((r,i)=>batch?(i%+batch[2]===+batch[1]-1):
 keys.has('all')||keys.has(area(r))||keys.has(String(r.id)));
a(selected.length>0&&selected.length<=2000);
const run=async(p,r,fixture)=>{
 const control=r.state==='비활성'?'./disabled-control.cjs':'./activate-control.cjs';
 const act=async f=>require(control)(p,f,r);
 const name=area(r);
 if(r.screen==='터미널')return require('./activate-terminal.cjs')(fixture,p,r,
  observe=>require('./activate-main.cjs')(p,r,f=>observe(()=>act(f))));
 if(name!=='relay'&&name!=='project')return require('./activate-'+name+'.cjs')(p,r,act);
 let observed;
 const stop=new Error('Matched target');
 try{
  await require('./'+name+'.cjs')(p,async(title,frame=p)=>{
   if(title!==r.screen)return;
   observed=await act(frame);
   throw stop;
  });
 }catch(e){if(e!==stop&&!observed)throw e}
 return observed||{error:'screen'};
};
(async()=>{
 const fixture=await require('../browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({headless:true,args:['--disable-gpu',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
 try{
  fs.writeFileSync(dst,'',{flag:'wx'});
  let complete=0,failed=0;
  for(const row of selected){
   const {id,width,theme}=row;
   const p=await b.newPage({serviceWorkers:'block',acceptDownloads:false,viewport:{width,height:width>500?900:844},
    hasTouch:width<500,isMobile:width<500});
   const start=Date.now(),errors=[];
   let result;
   try{
    await require('./activate-guard.cjs')(p,errors,fixture.url,theme);
    result=await run(p,row,fixture);
   }catch(e){result={error:e.name,where:e.stack.match(/[\w-]+\.cjs:\d+/g)?.slice(0,3)}}
   finally{
    try{await p.unrouteAll({behavior:'wait'})}
    finally{await p.close()}
   }
   if(errors.length)result.errors=[...new Set(errors)];
   fs.appendFileSync(dst,JSON.stringify({id,ms:Date.now()-start,...result})+'\n');
   if(!result.ok||errors.length)failed++;
   if(++complete%40===0)console.log(complete,failed);
  }
  console.log('Cases',complete,'failed',failed);
  if(failed)process.exitCode=1;
 }finally{await b.close();await fixture.close()}
})().catch(e=>{console.error(e.name,e.code);process.exitCode=1});
