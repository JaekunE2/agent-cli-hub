'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-side-'));
const key=require('node:crypto').randomBytes(32).toString('hex');
async function test(){
  fs.writeFileSync(path.join(dir,'.token'),key);
  fs.writeFileSync(path.join(dir,'config.json'),'{}');
  const host=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
  try{
    const fetchData=async url=>{
      const response=await host.api(url);
      assert.equal(response.status,200,url);
      return response.json();
    };
    assert.equal((await fetchData('calendar')).readOnly,true);
    assert.equal((await fetchData('schedules')).capabilities.readOnly,true);
    const main=path.join(dir,'gpu-queue.json');
    const expected=JSON.stringify({tickets:[],seq:101});
    fs.writeFileSync(main,expected);
    assert.equal((await fetchData('gpu')).readOnly,true);
    for(const url of ['calendar/task/add','calendar/event','schedules','schedules/example/run',
      'schedules/example/confirm-ended','gpu/request']){
      const response=await host.api(url,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:'{}'});
      assert.equal(response.status,503,url);
    }
    assert.equal(fs.readFileSync(main,'utf8'),expected);
    assert.equal(fs.existsSync(path.join(dir,'data/calendar.json')),false);
    assert.equal(fs.existsSync(path.join(dir,'gpu-queue-'+host.port+'.json')),false);
    console.log('PASS side Hub list views and blocked calendar, schedules and GPU mutations');
  }finally{await host.stop(true)}
}
test().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1});
