'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const work=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-pickle-e2e-'));
const key=randomUUID();
async function run(){
  fs.mkdirSync(work+'/data');
  fs.writeFileSync(work+'/.token',key);
  fs.writeFileSync(work+'/config.json',JSON.stringify({pickle:{port:7792}}));
  process.env.CCD_NATIVE_RELAY='0';
  const h=await require('./native-server-fixture.cjs')(work,key,null,null,true);
  try{
    a.notEqual(h.port,7777);
    const req=async(p,b,status=403,extra={})=>{
      const r=await h.api(p,{headers:{'x-token':key,'content-type':'application/json',...extra},
        ...(b?{method:'POST',body:JSON.stringify(b)}:{})});
      a.equal(r.status,status,`${p} returned HTTP ${r.status}`);
      return r;
    };
    // Non-7777 port & remote header isolation: /api/plugins/pickle must reject with 403
    await req('plugins/pickle',null,403);
    await req('plugins/pickle/files',null,403);
    await req('plugins/pickle/add',{text:'e2e task'},403);
    await req('plugins/pickle/upload',{name:'a.txt',data:Buffer.from('hi').toString('base64')},403);
    await req('plugins/pickle/config',{port:7792},403);
    await req('plugins/pickle/assistant',{name:'bird',op:'link'},403);
    await req('plugins/pickle',null,403,{'x-forwarded-for':'127.0.0.1'});
    await req('plugins/pickle',null,403,{'tailscale-user-login':'user@example.invalid'});
    await req('plugins/pickle',null,403,{'x-hub-relay-role':'full'});
    a(!fs.existsSync(work+'/data/plugins/pickle'));
    console.log('PASS native pickle E2E: port != 7777 & remote header 403 isolation');
  }finally{await h.stop(true)}
}
run().then(()=>fs.rmSync(work,{recursive:true,force:true})).catch(e=>{console.error(e.message);process.exitCode=1});
