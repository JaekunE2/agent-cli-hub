'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{once}=require('node:events');
const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'relay-mgmt-'));
const key=require('node:crypto').randomUUID(),base=dir+'/.agent-cli-hub',cfg=base+'/chbook-relay.json';
async function run(){
  process.env.CCD_NATIVE_RELAY='1';
  fs.mkdirSync(base);
  fs.writeFileSync(dir+'/.token',key);
  const mock=await require('./native-relay-mock.cjs')();
  let host;
  try{
    host=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
    fs.writeFileSync(base+'/chbook.json','{"hubId":"chb-existing"}');
    const request=async(route,data,status=200,headers={})=>{
      const res=await host.api('relay/'+route,{method:data?'POST':route.startsWith('devices')?'DELETE':'GET',
        headers:{'x-token':key,'content-type':'application/json',...headers},body:data?JSON.stringify(data):undefined});
      assert.equal(res.status,status,route);
      const raw=await res.text();
      assert(!/secret|hidden/.test(raw));
      return JSON.parse(raw);
    };
    const change=(name,status)=>request('toggle',{enabled:true,relayUrl:mock.base+'/'+name+'/'},status);
    assert.equal((await request('status')).enabled,false);
    await request('toggle',{enabled:true},403,{'x-forwarded-for':'127.0.0.1'});
    for(const relayUrl of ['http://example.invalid','https://a@b.invalid','https://example.invalid/?t=1'])
      await request('toggle',{enabled:true,relayUrl},400);
    const st=await change('one');
    assert(st.connected&&st.devicesVerified&&st.hubId==='chb-existing');
    assert.equal(st.devices[0].label,'mobile');
    const reads=mock.reads;
    assert.equal((await request('status?view=fallback')).fixedUrl,mock.base+'/one/h/chb-existing/');
    assert.equal(mock.reads,reads);
    await change('one');
    assert.equal(mock.registers,1);
    assert.equal(mock.connections.size,1);
    const original=fs.readFileSync(cfg,'utf8'),first=mock.socket;
    await change('bad',502);
    assert(fs.readFileSync(cfg,'utf8')===original);
    assert(first===mock.socket&&first.readyState===1);
    const response=once(first,'message',{signal:AbortSignal.timeout(3000)});
    first.send(JSON.stringify({type:'http_req',method:'GET',path:'/api/relay/status?private=hidden',role:'readonly',reqId:1}));
    const frame=JSON.parse((await response)[0]);
    assert.equal(frame.status,200);
    assert.equal(JSON.parse(Buffer.from(frame.body,'base64')).canManage,false);
    assert.equal((await request('diagnostics')).recent.at(-1).status,200);
    await require('./native-relay-devices.cjs')(request,mock);
    assert((await change('two')).connected&&mock.rotated());
    assert.equal((await request('toggle',{enabled:false})).enabled,false);
    await request('pair-code',{},409);
    fs.writeFileSync(cfg,'{');
    const before=mock.registers;
    await change('one',503);
    assert.equal(mock.registers,before);
    assert.equal(fs.readFileSync(cfg,'utf8'),'{');
    console.log('Relay URL, authentication rollback, rotation, QR, device revoke, diagnostics, disk conflict passed');
  }finally{
    try{await host?.stop(true)}finally{mock.close()}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
