'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const exe=path.join(require('./native-check-assets.cjs')().bin,'ccd.exe');
module.exports=async(cwd,png,jpg,jelly)=>{
  const call=(ok,...args)=>{
    const r=spawnSync(exe,['convert',...args],{cwd,windowsHide:true,encoding:'utf8',timeout:30000});
    if(r.error)throw r.error;
    a.equal(r.status,ok?0:1,r.stderr);
    return JSON.parse(r.stdout);
  };
  const catalog=call(true,'catalog','filee','png');
  a(catalog.items.some(i=>i.extensions.includes('png')));
  if(jelly){
    await require('./native-jelly-cli.cjs')(cwd);
    const first=call(true,'catalog','jelly');
    a.equal(first.items.length,30);
    a.equal(first.next,30);
    const next=call(true,'catalog','jelly','','30');
    a(next.items.every(t=>!first.items.some(i=>i.id===t.id)));
    a(call(true,'catalog','jelly','image-resizer').items.some(i=>i.id==='image/image-resizer'));
    a(call(false,'catalog','jelly','test','-1').error);
  }
  a(call(true,'targets','sample.png').targets.includes('jpg'));
  a.deepEqual(call(true,'targets','test.unknown_ext').targets,[]);
  const input='테스트 샘플.png',output='결과.jpg';
  fs.writeFileSync(path.join(cwd,input),png,{flag:'wx'});
  const filee=(ok,file)=>call(ok,'filee',input,'--out',file,'--to','jpg');
  a.equal(filee(true,output).bytes,jpg.length);
  a(fs.readFileSync(path.join(cwd,output)).equals(jpg));
  a(filee(false,'bad.png').error);
  a(!fs.existsSync(path.join(cwd,'bad.png')));
  fs.writeFileSync(path.join(cwd,output),'unchanged');
  a(filee(false,output).error);
  a.equal(fs.readFileSync(path.join(cwd,output),'utf8'),'unchanged');
  await require('./native-convert-docs.cjs')(cwd);
  console.log('PASS native ccd catalogs, pagination, unicode, existing file and conversion parity');
};
if(require.main===module){
  const [cwd,png,jpg,jelly]=process.argv.slice(2);
  module.exports(cwd,Buffer.from(png,'base64'),Buffer.from(jpg,'base64'),jelly==='true')
    .catch(e=>{console.error(e);process.exitCode=1});
}
