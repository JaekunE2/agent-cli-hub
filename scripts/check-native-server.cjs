'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),start=require('./native-server-fixture.cjs');
async function test(){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'rust-hub-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx',mode:0o600});
  let server=await start(cwd,key);
  try{
    const {api,id,port}=server;
    const anonymous=await api('overview',{headers:{}});
    assert.equal(anonymous.status,401);
    assert.deepEqual(await anonymous.json(),{error:'bad token'});
    const overview=await (await api('overview')).json();
    assert.equal(overview.services.hub.port,port);
    assert.equal(overview.services.ptyHost.pid,id.ptyPid);
    assert.equal(overview.services.ptyHost.ok,true);
    assert.equal(overview.services.ptyHost.port,id.ptyPort);
    const normal=overview.services.hub.recovery;
    assert.equal(normal.runtime,'Rust');
    assert.equal(normal.lostAt,undefined);
    assert(normal.apiAt>=normal.ptyAt);
    const header=(headers)=>api('overview',{headers});
    assert.equal((await header({'x-token':key,origin:'https://example.invalid'})).status,401);
    const auth=await api('auth/cookie');
    const raw=auth.headers.get('set-cookie');
    assert(raw.includes('HttpOnly; SameSite=Strict'));
    const cookie=raw.split(';')[0];
    assert.equal((await header({cookie})).status,200);
    const denied=await api('desktop/shutdown',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({stopPty:true,ptyPid:id.ptyPid})});
    assert.equal(denied.status,409);
    const resume=await require('./native-live-terminal.cjs')(server,key,cwd);
    await server.stop(false);
    server=null;
    const lostAt=Date.now();
    server=await start(cwd,key,{...id,recoveryFrom:[id.pid,lostAt,-1].join(',')});
    const details=async()=> (await (await server.api('overview')).json()).services.hub.recovery;
    const recovered=await details();
    assert.equal(recovered.priorPid,id.pid);
    assert.equal(recovered.exitCode,'0xFFFFFFFF');
    assert.equal(recovered.lostAt,lostAt);
    assert(recovered.readyAt>=lostAt);
    assert.equal(recovered.ptyPid,id.ptyPid);
    assert.equal((await details()).readyAt,recovered.readyAt);
    assert.equal(server.id.ptyPid,id.ptyPid);
    await server.stop(false);
    server=null;
    server=await start(cwd,key,{ptyPort:id.ptyPort});
    assert.equal(server.id.ptyPid,id.ptyPid);
    await resume(server.api);
    assert.notEqual(server.id.pid,id.pid);
    // A restart preserves an unexpired browser session. Rotating the fixture key revokes it.
    assert.equal((await server.api('overview',{headers:{cookie}})).status,200);
    await server.stop(true);
    server=null;
    const next=require('node:crypto').randomUUID();
    fs.writeFileSync(path.join(cwd,'.token'),next);
    server=await start(cwd,next);
    assert.equal((await server.api('overview',{headers:{cookie}})).status,401);
    assert.equal((await server.api('overview')).status,200);
  }finally{if(server)await server.stop(true)}
  fs.unlinkSync(path.join(cwd,'.token'));
  fs.rmdirSync(cwd);
  console.log('Native server authentication, identity, restart and PTY continuity passed');
}
test();
