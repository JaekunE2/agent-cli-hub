'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),groups=require('./workplan-groups.cjs');
const args=process.argv.slice(2),root=path.resolve(__dirname,'../..');
const env={...process.env,HUB_NATIVE_DEV:'1',CCD_NATIVE_RELAY:'0',CCD_TEST_REGISTERED_APPCONTAINER:'0'};
delete env.HUB_STAGED_CHECK;
if(args[0]==='--staged'){
  args.shift();
  const dir=path.resolve(args.shift());
  require('../../scripts/native-check-assets.cjs').staged(dir);
  env.HUB_STAGED_CHECK=dir;
  env.HUB_NATIVE_DEV='0';
}
const waves=args.length?[...new Set(args)]:Object.keys(groups);
for(const wave of waves)a.ok(Object.hasOwn(groups,wave),'Expected W1 to W7');
const checks=waves.flatMap(wave=>groups[wave]);
a.equal(new Set(checks).size,checks.length,'Duplicate regression');
const failures=[];
for(const name of checks){
  a.match(name,/^(scripts\/)?[\w-]+$/);
  const file=(name.startsWith('scripts/')?name:'hub/tests/'+name)+'.cjs';
  const dir=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'hqa-'));
  try{
    const start=Date.now();
    const res=spawnSync(process.execPath,[file],{cwd:root,windowsHide:true,encoding:'utf8',
      env:{...env,TEMP:dir.path,TMP:dir.path},maxBuffer:8<<20});
    if(res.status!==0){
      failures.push(name);
      // Never copy fixture URLs, requests or terminal contents to the report.
      const frames=(res.stderr||'').match(/[\w-]+\.cjs:\d+(?::\d+)?/g);
      console.error('FAIL',file,res.status,res.error?.code||'',frames?.slice(0,4).join(' ')||'');
    }else console.log('PASS',file,Date.now()-start+'ms');
  }finally{dir.remove()}
}
console.log('Passed',checks.length-failures.length,'/',checks.length);
if(failures.length)process.exitCode=1;
