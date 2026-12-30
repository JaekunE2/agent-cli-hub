'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,call})=>{
  const folder=path.join(dir,'우리 앱');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder,'icon.png'),png);
  fs.writeFileSync(path.join(folder,'app.json'),JSON.stringify({id:'local',name:'테스트',version:'2.0',
    store:{icon:'icon.png'},requires:{ccd:'>=99999.0.0'}}));
  await call({source:folder+'-missing'},400);
  await call({source:folder});
  const local=(await call()).entries.find(e=>e.name==='테스트');
  a.ok(local&&local.key.startsWith('local:'));
  a.equal(local.local,undefined);
  a.equal(local.version,'2.0');
  a.equal(local.compatible,false);
  a.ok(local.unmet.length);
  a.match(local.icon,/^\/api\/apps-store\/asset\?/);
  const icon=await h.api(local.icon.slice(5));
  a.equal(icon.status,200);
  a.deepEqual(Buffer.from(await icon.arrayBuffer()),png);
  const asset=file=>h.api('apps-store/asset?'+new URLSearchParams({key:local.key,file}));
  for(const file of ['app.json','../icon.png','screenshots/../icon.png']){
    a.equal((await asset(file)).status,404,file);
  }
  await call({source:folder},200,'DELETE');
  a.equal((await asset('icon.png')).status,404);
  a.ok(fs.existsSync(path.join(folder,'app.json')));
};
