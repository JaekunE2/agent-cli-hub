'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{once}=require('node:events');
const base=path.resolve(process.argv[2]),source=path.join(base,'payload/hub');
const installed=process.argv[3]==='--installer';
let bin=!installed&&process.argv[3]?path.resolve(process.argv[3]):path.join(base,'payload/runtime');
async function run(){
  const net=require('node:net').createServer().listen(0,'127.0.0.1');
  await once(net,'listening');
  const port=net.address().port;
  await new Promise(resolve=>net.close(resolve));
  const scratch=fs.mkdtempSync(path.join(base,'cold-'));
  const dir=installed?path.join(scratch,'hub'):scratch;
  let stopped=true;
  try{
    if(installed){
      bin=path.join(scratch,'runtime');
      require('node:child_process').execFileSync(path.join(process.env.ProgramFiles,'7-Zip/7z.exe'),
        ['x',path.join(base,'Agent-CLI-Hub-Setup.exe'),'-o'+scratch,
          'runtime/ccd.exe','runtime/hub-server.exe','runtime/ptyhost.exe',
          'hub/public/*','hub/i18n/*','hub/plugins/*','hub/vendor/*','-x!hub/vendor/office/*.js'],
        {windowsHide:true});
    }else for(const name of ['public','vendor','plugins','i18n']){
      fs.cpSync(path.join(source,name),path.join(dir,name),{recursive:true,
        filter:file=>path.dirname(file)!==path.join(source,'vendor/office')||!file.endsWith('.js')});
    }
    const env={...process.env,TMP:scratch,TEMP:scratch,HUB_DIR:dir,USERPROFILE:dir,HOME:dir,APPDATA:dir,LOCALAPPDATA:dir,
      CCD_PORT:String(port),CCD_PTY_PORT:'0',CCD_USAGE_URL:'disabled',CCD_USAGE_RESTART:'0',
      CCD_TELEGRAM:'0',CCD_GPU_GRANT:'0',CCD_RECOVER:'0',CCD_AUTOPILOT:'0',CCD_SCHEDULES:'0'};
    for(const k of ['CCD_BASE','CCD_TOKEN','CCD_PTY_PID','CCD_RECOVERY_FROM'])delete env[k];
    const up=()=>spawnSync(path.join(bin,'ccd.exe'),['up','--json'],{cwd:dir,env,windowsHide:true,encoding:'utf8',timeout:30000});
    const first=up();
    a.equal(first.status,0,first.stderr);
    const started=JSON.parse(first.stdout);
    a.equal(started.alreadyRunning,false);
    stopped=false;
    const key=fs.readFileSync(path.join(dir,'.token'),'utf8').trim();
    const get=(route,opts={})=>fetch('http://127.0.0.1:'+port+route,{signal:AbortSignal.timeout(15000),...opts,
      headers:{'x-token':key,...opts.headers}});
    await require('./verify-cold-start.cjs')({first,started,up,get,bin,port,done:()=>{stopped=true}});
  }finally{
    if(stopped&&fs.realpathSync.native(scratch)===scratch&&path.dirname(scratch)===base&&/^cold-[\w-]+$/.test(path.basename(scratch)))
      fs.rmSync(scratch,{recursive:true,maxRetries:5});
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
