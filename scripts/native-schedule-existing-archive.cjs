'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const hash=v=>createHash('sha256').update(v).digest('hex');
module.exports=ctx=>{
  const {cwd,read,write}=ctx,db=read('schedules'),store=read('apps');
  const stamp=Date.now(),at=new Date(stamp).toISOString();
  const app={id:'stored',createdAt:at,cwd,actions:[{id:'report'}],outputs:{viewDir:'views'}};
  store.apps.push(app);
  write('apps',store);
  const id=randomUUID(),target={appId:app.id,actionId:'report'};
  const source=path.join(cwd,'views','보고서.HTML'),dir=path.join(cwd,'data','schedule-results');
  const bytes=Buffer.from('saved'),size=bytes.length,digest=hash(bytes);
  const prefix=hash(JSON.stringify([app.id,at])).slice(0,32);
  const name=hash(JSON.stringify([id,target.actionId,cwd,'view',source,size,stamp,digest]));
  const file=path.join(dir,prefix+'-'+stamp+'-'+name+'.html'),link=path.join(cwd,'linked');
  fs.mkdirSync(dir);
  fs.writeFileSync(file,bytes,{flag:'wx'});
  db.schedules.push({...db.schedules[0],id:'archive',target});
  db.runs.push({id,scheduleId:'archive',trigger:'manual',createdAt:at,finishedAt:at,slotAt:at,
    status:'succeeded',targetSnapshot:target,
    appOutput:{path:source,size,mtimeMs:stamp,kind:'view',archive:{at:stamp,digest}}});
  write('schedules',db);
  return async()=>{
    const url='schedules/archive/runs/'+id+'/result';
    const retention=(await ctx.api('schedules')).capabilities.appOutputRetention;
    a.deepEqual(retention,{days:30,fileMiB:8,totalMiB:128,files:500});
    a.equal(await (await ctx.result(url)).text(),'saved');
    fs.linkSync(file,link);
    try{
      const denied=await ctx.result(url);
      a.equal(denied.status,404);
      const row=(await ctx.api('schedules/archive/runs')).items[0];
      a.equal(row.appOutputStatus,'unavailable');
      a.equal(row.hasAppOutput,undefined);
    }finally{fs.unlinkSync(link)}
    a.equal(await (await ctx.result(url)).text(),'saved');
    console.log('PASS archived hard-link refusal, restored single-link access and storage limits');
  };
};
