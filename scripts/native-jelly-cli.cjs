'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const exe=path.join(require('./native-check-assets.cjs')().bin,'ccd.exe');
function execute(cwd,options,steps,ok=true){
  const r=spawnSync(exe,['convert','jelly','data/csv-json-converter',...options,'--steps','-'],
    {cwd,encoding:'utf8',input:JSON.stringify(steps),windowsHide:true});
  if(r.error)throw r.error;
  a.equal(r.status,ok?0:1,r.stderr);
  return JSON.parse(r.stdout);
}
module.exports=async function check(cwd){
  const src='자료.csv',dst='result.json';
  const source='first,last\n한국어,테스트';
  fs.writeFileSync(path.join(cwd,src),source,{flag:'wx'});
  const got=execute(cwd,[src,'--out',dst],[['wait','Done'],['save','Save']]);
  const result=[{first:'한국어',last:'테스트'}];
  a.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd,dst),'utf8')),result);
  a.equal(got.saved.bytes,fs.statSync(path.join(cwd,dst)).size);
  a(got.inputs[0].accept.includes('.csv'));
  a(execute(cwd,['--out',dst],[['save',13]],false).error);
  a(execute(cwd,[],[['save','Save']],false).error);
  a(execute(cwd,[],[['unknown',1]],false).error);
  a(execute(cwd,['--input','-1'],[],false).error);
  const options=execute(cwd,[],[['click','Sample'],['select',2,'comma'],['fill',9,source],['wait','Done']]);
  a.deepEqual(JSON.parse(options.fields.find(f=>f.label==='Result').value),result);
  console.log('PASS ccd Jelly file, CLI steps via stdin, click, fill, select, wait, download, overwrite guard');
};
if(require.main===module){
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jelly-cmd-'));
  module.exports(tmp).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
    for(const file of fs.readdirSync(tmp))fs.unlinkSync(path.join(tmp,file));
    fs.rmdirSync(tmp);
  });
}
