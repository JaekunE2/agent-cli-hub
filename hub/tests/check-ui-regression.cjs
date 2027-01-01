'use strict';
// Run only the reviewed local fixtures. Never follow a real Hub URL or use a live browser profile.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const sets=['chat','sessions','tools','display'];
const args=process.argv.slice(2);
const tests=(args.length?args:sets).flatMap(group=>{
  assert.ok(sets.includes(group),'Expected '+sets.join(', '));
  return fs.readFileSync(path.join(__dirname,'ui-regression',group+'.txt'),'utf8').trim().split(/\s+/);
});
assert.equal(new Set(tests).size,tests.length,'Duplicate test');
if(!args.length)assert.equal(tests.length,394);
const launch=`
  const c=require('./hub/node_modules/playwright').chromium;
  const start=c.launch.bind(c);
  c.launch=({args=[],...opts}={})=>start({...opts,headless:true,args:[...args,'--disable-gpu',
    '--host-resolver-rules=MAP ach-fixture.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  require('./'+process.argv[1]);`;
const env={...process.env,HUB_NATIVE_DEV:'1',CCD_NATIVE_RELAY:'0',CCD_TEST_REGISTERED_APPCONTAINER:'0'};
for(const key of ['HUB_SCREENSHOT','HUB_URL','HUB_PIN_SHOT','MOTION_QA','HUB_PLAYWRIGHT',
  'HUB_STAGED_CHECK','HUB_PICKLE_TEST_UI','HUB_THEME_SHOTS'])delete env[key];
const failures=[];
for(const name of tests){
  assert.match(name,/^[a-z0-9-]+$/);
  const file='hub/tests/'+name+'-browser.cjs';
  const temp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'hub-ui-'));
  try{
    const start=Date.now();
    const r=spawnSync(process.execPath,['-e',launch,file],{cwd:root,windowsHide:true,
      env:{...env,TEMP:temp.path,TMP:temp.path},encoding:'utf8',maxBuffer:3<<20});
    if(r.status===0)console.log('PASS',name,Date.now()-start+'ms');
    else{
      const sites=(r.stderr||'').match(/[\w-]+\.c?js:\d+(?::\d+)?/g);
      console.error('FAIL',name,r.status,r.error?.code||'',sites?.slice(0,4).join(' ')||'');
      failures.push(name);
    }
  }finally{temp.remove()}
}
console.log('Passed',tests.length-failures.length,'/',tests.length);
if(failures.length)process.exitCode=1;
