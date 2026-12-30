'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
async function check(){
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'archive-server-'));
  const key=randomUUID(),dir=path.join(cwd,'data'),results=path.join(dir,'schedule-results');
  const views=path.join(cwd,'views'),source=path.join(views,'보고서.html');
  fs.mkdirSync(views);fs.mkdirSync(dir);
  fs.writeFileSync(path.join(cwd,'.token'),key);
  const app={id:'demo',createdAt:new Date().toISOString(),cwd,actions:[{id:'report'}],outputs:{viewDir:'views'}};
  const save=a=>fs.writeFileSync(path.join(dir,'apps.json'),JSON.stringify({apps:[a]}));
  save(app);
  fs.writeFileSync(source,'original');
  const {size,mtimeMs}=fs.statSync(source);
  const target={appId:app.id,actionId:'report'},id=randomUUID(),at=app.createdAt;
  const s={id:'job',state:'paused',revision:1,target,trigger:{kind:'interval',everyMinutes:5}};
  const row={id,scheduleId:s.id,trigger:'manual',createdAt:at,finishedAt:at,slotAt:at,status:'succeeded',targetSnapshot:target};
  const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const digest=hash(fs.readFileSync(source)),stamp=Date.now();
  row.appOutput={path:source,size,mtimeMs,kind:'view',archive:{at:stamp,digest}};
  const prefix=hash(JSON.stringify([app.id,at])).slice(0,32);
  const name=hash(JSON.stringify([id,target.actionId,fs.realpathSync(cwd),'view',source,size,mtimeMs,digest]));
  const file=path.join(results,prefix+'-'+stamp+'-'+name+'.html');
  fs.mkdirSync(results);
  fs.copyFileSync(source,file);
  fs.unlinkSync(source);
  const store=()=>fs.writeFileSync(path.join(dir,'schedules.json'),JSON.stringify({
    schemaVersion:1,seq:1,schedules:[s],runs:[row],manualRequests:{}}));
  store();
  const server=await require('./native-server-fixture.cjs')(cwd,key);
  try{
    const url='schedules/job/runs/'+id+'/result';
    const read=(headers={},route=url)=>server.api(route,{headers:{'x-token':key,...headers}});
    await require('./check-archive-read.cjs')({url,read,app,save,file,row,store,cwd});
    await require('./check-archive-live.cjs')({url,read,source,row,store});
    await require('./check-archive-legacy.cjs')({read,source,row,store,dir});
    const call=(route,method='GET',headers={})=>server.api(route,{method,headers:{'x-token':key,...headers}});
    const missingRoute=await call('schedules/nonexistent/unknown');
    assert.equal(missingRoute.status,404);
    assert.equal((await missingRoute.json()).code,'SCHEDULE_MISSING');
    const badList=await call('schedules','PUT');
    assert.equal(badList.status,405);
    const listAllow=badList.headers.get('allow')||'';
    assert(listAllow.includes('GET')&&listAllow.includes('POST'),listAllow);
    assert.equal((await badList.json()).code,'METHOD_NOT_ALLOWED');
    const badPreview=await call('schedules/preview','DELETE');
    assert.equal(badPreview.status,405);
    assert.equal(badPreview.headers.get('allow'),'POST');
    assert.equal((await badPreview.json()).code,'METHOD_NOT_ALLOWED');
    const badResult=await call('schedules/x/runs/y/result','POST');
    assert.equal(badResult.status,405);
    assert.equal(badResult.headers.get('allow'),'GET');
    assert.equal((await badResult.json()).code,'METHOD_NOT_ALLOWED');
    const missingResult=await call('schedules/missing/runs/missing/result');
    assert.equal(missingResult.status,404);
    assert.ok((await missingResult.json()).error);
    const remoteResult=await call('schedules/x/runs/y/result','GET',{'x-forwarded-for':'10.0.0.2'});
    assert.equal(remoteResult.status,403);
    assert.equal((await remoteResult.json()).code,'LOCAL_REQUIRED');
    console.log('PASS native archive route, original JS data, ranges, publication, integrity and remote denial');
  }finally{
    await server.stop(true);
    fs.rmSync(cwd,{recursive:true,force:true});
  }
}
check().catch(e=>{console.error(e);process.exitCode=1});
