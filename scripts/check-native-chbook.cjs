'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {bootCHBookOnPort,getFreePort}=require('../hub/tests/chbook-relay-fixture.cjs');
const cwd=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'native-chbook-'));
const key=require('node:crypto').randomUUID();
async function run(){
  process.env.CCD_NATIVE_RELAY='1';
  fs.writeFileSync(cwd+'/.token',key);
  require('./native-check-assets.cjs')().ui(cwd);
  const {id}=require('./native-history-data.cjs')(cwd);
  const service=await bootCHBookOnPort(await getFreePort(),cwd+'/board.json');
  let host;
  try{
    host=await require('./native-server-fixture.cjs')(cwd,key,null,null,true);
    const api=async(route,body)=>{
      const res=await host.api('relay/'+route,{method:body?'POST':route.startsWith('devices')?'DELETE':'GET',
        headers:{'x-token':key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
      assert.equal(res.status,200,route.split('?')[0]+' returned HTTP '+res.status);
      return res.json();
    };
    const status=await api('toggle',{enabled:true,relayUrl:service.baseUrl});
    assert(status.connected&&status.devicesVerified);
    const pair=await api('pair-code',{label:'Mobile',role:'readonly'});
    assert(pair.pairUrl.startsWith(status.fixedUrl)&&pair.qrDataUrl.startsWith('data:image/svg+xml;base64,'));
    const register=()=>fetch(status.fixedUrl+'_pair',{method:'POST',redirect:'manual',
      body:new URLSearchParams({code:pair.code,label:'Phone'})});
    const response=await register();
    assert.equal(response.status,303);
    const headers={cookie:response.headers.get('set-cookie').split(';')[0]};
    assert.notEqual((await register()).status,303);
    const read=()=>fetch(status.fixedUrl+'api/overview',{headers,redirect:'manual',signal:AbortSignal.timeout(5000)});
    const overview=await read();
    assert.equal(overview.status,200);
    assert(Array.isArray((await overview.json()).terms));
    assert.equal((await fetch(status.fixedUrl+'api/relay/toggle',{headers,method:'POST',body:'{}'})).status,403);
    const remote=async path=>{
      const res=await fetch(status.fixedUrl+'api/'+path,{headers,signal:AbortSignal.timeout(5000)});
      assert.equal(res.status,200);
      const body=await res.text();
      assert(!body.includes('private'));
      return JSON.parse(body);
    };
    assert.equal((await remote('recent')).sessions.length,3);
    const transcript=await remote('transcript?id='+id(1)+'&limit=40&resume=1');
    assert.equal(transcript.messages.at(-1).text,'답변 179');
    assert.equal(transcript.readingPage.messages[0].text,'작업 요청');
    await require('./native-chbook-history.cjs')(status.fixedUrl,headers.cookie,id(1));
    const st=await api('status');
    assert(st.connected&&st.devicesVerified&&st.devices.length===1);
    const dev=st.devices[0];
    assert(dev.role==='readonly'&&dev.label==='Phone');
    await api('devices?id='+encodeURIComponent(dev.id));
    assert.equal((await read()).status,401);
    await require('./native-chbook-reopen.cjs')({api,base:status.fixedUrl,relayUrl:service.baseUrl,id:id(1)});
    await api('toggle',{enabled:false});
    console.log('PASS CHBook local server and native Hub: one-time pairing, mobile overview, history, readonly and revocation');
  }finally{
    try{await host?.stop(true)}finally{await service.stop()}
  }
}
run().catch(e=>{
  const sites=e.stack?.match(/[a-z-]+\.cjs:\d+:\d+/gi)?.slice(0,6);
  console.error(e.name,e.code||'',sites||[]);
  process.exitCode=1;
}).finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
