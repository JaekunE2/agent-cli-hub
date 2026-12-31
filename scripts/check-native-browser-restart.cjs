'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const start=require('./native-server-fixture.cjs');
async function test(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-browser-'));
  const key=require('node:crypto').randomUUID();
  fs.mkdirSync(dir+'/data');
  fs.writeFileSync(dir+'/.token',key);
  process.env.CCD_NATIVE_RELAY='0';
  let cookie;
  for(let i=0;i<2;i++){
    const h=await start(dir,key,null,null,'side');
    try{
      if(!i){
        const res=await h.api('auth/cookie');
        assert.equal(res.status,200);
        cookie=res.headers.get('set-cookie').split(';')[0];
      }
      const status=async headers=>(await h.api('overview',{headers})).status;
      assert.equal(await status({cookie}),200);
      assert.equal(await status({cookie:cookie+'x'}),401);
      assert.equal(await status({cookie,origin:'https://example.invalid'}),401);
      const expired=await fetch('http://127.0.0.1:'+h.port+'/',{headers:{accept:'text/html'}});
      assert.equal(expired.status,401);
      assert.match(await expired.text(),/허브 런처/);
    }finally{await h.stop(true)}
  }
  fs.rmSync(dir,{recursive:true,force:true});
  console.log('Browser restart, denial and recovery screen passed');
}
test().catch(e=>{console.error(e.name,e.code);process.exitCode=1});
