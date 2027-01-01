'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const start=require('../../scripts/native-server-fixture.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.resolve('dist/wiki-media-test-'));
 const key=require('node:crypto').randomBytes(32).toString('hex');
 let server;
 try{
  require('../../scripts/native-ui-fixture.cjs')(dir,false);
  fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
  server=await start(dir,key,null,null,'side');
  const {api,port}=server;
  const data=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64');
  const send=async body=>{
    const r=await api('wiki-media',{method:'POST',body});
    assert.equal(r.status,200);
    return r.json();
  };
  const first=await send(data);
  assert.deepEqual(await send(data),first);
  const url='wiki-media?id='+first.id;
  const file=await api(url);
  assert.equal(file.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),data);
  assert.equal((await api(url,{headers:{}})).status,401);
  assert.equal((await api('wiki-media?id=../abc')).status,400);
  const other=await send('<svg onload="alert(0)">');
  assert.equal((await api('wiki-media?id='+other.id)).headers.get('content-disposition'),'attachment');
  for(const name of fs.readdirSync('hub/public').filter(n=>/^wiki-/.test(n))){
   const r=await fetch('http://127.0.0.1:'+port+'/'+name,{headers:{'x-token':key}});
   assert.equal(r.status,200,name);
  }
  console.log('PASS media: round trip, dedup, auth, paths, download isolation, wiki assets');
 }finally{
  if(server)await server.stop(true);
  if(fs.realpathSync(dir)===dir&&path.dirname(dir)===path.resolve('dist')&&path.basename(dir).startsWith('wiki-media-test-'))fs.rmSync(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
