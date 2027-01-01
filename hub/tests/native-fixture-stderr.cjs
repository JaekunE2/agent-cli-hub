'use strict';
// A test failure must reach the runner even while a detached descendant is still alive.
const a=require('node:assert/strict'),cp=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),{setTimeout:wait}=require('node:timers/promises');

async function descendant(){
  process.stderr.write('fixture diagnostic\n');
  // A bad port makes the test harness fail before it contacts any server.
  process.stdout.write('0\n');
  for(let i=0;i<100&&!fs.existsSync('release');i++)await wait(25);
  fs.writeFileSync('done',fs.existsSync('release')?'released':'expired');
}

async function fixture(){
  const spawn=cp.spawn;
  cp.spawn=(exe,args,options)=>{
    a.equal(path.basename(exe),'hub-server.exe');
    const child=spawn(process.execPath,[__filename,'descendant'],{...options,detached:true});
    child.unref();
    return child;
  };
  delete process.env.HUB_STAGED_CHECK;
  process.env.HUB_NATIVE_DEV='0';
  const start=require('../../scripts/native-server-fixture.cjs');
  await a.rejects(start(process.cwd(),'fixture'),{code:'ERR_ASSERTION'});
  await wait(60);
  process.exit(17);
}

async function run(){
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'hub-stderr-'));
  const file=name=>path.join(tmp.path,name);
  try{
    const r=cp.spawnSync(process.execPath,[__filename,'fixture'],{
      cwd:tmp.path,windowsHide:true,encoding:'utf8'
    });
    fs.writeFileSync(file('release'),'');
    for(let i=0;i<150&&!fs.existsSync(file('done'));i++)await wait(25);
    a.equal(r.status,17);
    a.match(r.stderr,/fixture diagnostic/);
    a.equal(fs.readFileSync(file('done'),'utf8'),'released');
    console.log('PASS fixture diagnostics, failure status and independent runner exit');
  }finally{tmp.remove()}
}

const mode=process.argv[2];
if(mode)a.match(path.basename(process.cwd()),/^hub-stderr-[a-zA-Z0-9]+$/);
const main=mode==='fixture'?fixture:mode==='descendant'?descendant:run;
main().catch(e=>{console.error(e.name,e.code,e.actual==='expired'?'descendant delayed the runner':'fixture error');process.exitCode=1});
