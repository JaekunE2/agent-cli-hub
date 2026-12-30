'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const assert=require('node:assert/strict'),{native,transfer}=require('./native-import-fixture.cjs');
const cycle=require('./installed-cycle.cjs');
async function free(){
  const sock=net.createServer();
  await new Promise((resolve,reject)=>sock.once('error',reject).listen(0,'127.0.0.1',resolve));
  const {port}=sock.address();
  await new Promise(resolve=>sock.close(resolve));
  assert.ok(port>10000);
  return port;
}
async function verify(root,installed){
  const runtime=process.argv[2]==='--startup'?path.resolve('dist/native-target/debug'):path.join(root,'runtime');
  const hub=path.join(root,'hub'),exe=path.join(runtime,'hub-server.exe');
  if(installed)assert.ok(fs.existsSync(exe)&&!fs.existsSync(path.join(hub,'.token')));
  else fs.mkdirSync(hub);
  const home=fs.mkdtempSync(path.join(root,'private-')),src=path.join(home,'구 버전');
  fs.mkdirSync(path.join(src,'data'),{recursive:true});
  fs.writeFileSync(path.join(src,'data/ui-prefs.json'),JSON.stringify({
    theme:'matrix',matrixRain:'still',motion:'off',desktopLayout:{'ach-side-width':'324'}
  }));
  fs.writeFileSync(path.join(src,'data/projects.json'),JSON.stringify({projects:[
    {id:'test1',name:'테스트',cwd:home,tasks:[],autopilot:true}
  ]}));
  if(!installed){
    transfer(src,hub);
    const read=file=>JSON.parse(fs.readFileSync(path.join(hub,file)));
    assert.equal(read('config.json').resumeFavorites,false);
    assert.equal(read('data/ui-prefs.json').desktopLayout['ach-side-width'],'324');
    assert.ok(read('data/projects.json').projects[0].pausedAt);
    console.log('Isolated desktop import passed');
    return;
  }
  const vault=path.join(home,'Test Vault');
  fs.mkdirSync(path.join(home,'obsidian'));
  fs.mkdirSync(path.join(vault,'.obsidian'),{recursive:true});
  fs.writeFileSync(path.join(home,'obsidian','obsidian.json'),JSON.stringify({vaults:{
    valid:{path:vault},missing:{path:path.join(home,'missing')}
  }}));
  const port=await free(),pty=await free();
  assert.notEqual(port,pty);
  const env={USERPROFILE:home,HOME:home,LOCALAPPDATA:home,APPDATA:home,TEMP:home,TMP:home,
    SystemRoot:process.env.SystemRoot,ComSpec:process.env.ComSpec,Path:process.env.Path,
    CODEX_HOME:path.join(home,'.codex'),CCD_USAGE_URL:'disabled',CCD_USAGE_RESTART:'0',
    CCD_PORT:String(port),CCD_PTY_PORT:String(pty),CCD_NATIVE_RELAY:'1',CCD_DESKTOP_LAUNCHER:'1',ACH_LANG:'ko'};
  native(path.join(runtime,'hub-import.exe'),src,hub,env);
  fs.renameSync(src,src+'-removed');
  const config=path.join(hub,'config.json');
  const prefs=JSON.parse(fs.readFileSync(config));
  assert.equal(prefs.resumeFavorites,false);
  fs.writeFileSync(config,JSON.stringify({...prefs,remote:'off'}));
  for(const lang of ['ko','en'])await cycle({exe,hub,env:{...env,ACH_LANG:lang},port,pty});
  console.log('Installed migration and cold restart passed',port,pty);
}
(async()=>{
  const temp=fs.realpathSync(require('node:os').tmpdir());
  const arg=process.argv[2];
  if(arg==='--startup'){
    const dir=fs.mkdtempSync(path.join(temp,'native-startup-'));
    try{
      require('./native-ui-fixture.cjs')(path.join(dir,'hub'),false);
      await verify(dir,true);
    }finally{fs.rmSync(dir,{recursive:true,force:true})}
    return;
  }
  if(!arg||arg==='--native'||path.basename(path.resolve(arg))!=='runtime-check'){
    const dir=fs.mkdtempSync(path.join(temp,'installed-import-'));
    try{await verify(dir,false)}finally{fs.rmSync(dir,{recursive:true,force:true})}
    return;
  }
  const root=fs.realpathSync(arg);
  assert.equal(path.basename(root),'runtime-check');
  assert.ok(root.startsWith(path.resolve('dist')+path.sep) ||
    (path.dirname(path.dirname(root))===temp && /^hub-verify-[0-9a-f-]{36}$/.test(path.basename(path.dirname(root)))));
  await verify(root,true);
})().catch(e=>{console.error(e.message.slice(0,160),e.stack.split('\n').find(x=>x.includes('.cjs:')));process.exitCode=1});
