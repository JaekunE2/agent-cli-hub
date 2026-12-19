'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const src=path.resolve(__dirname,'..');

async function port(){
  const socket=require('node:net').createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const {port}=socket.address();
  await new Promise(ok=>socket.close(ok));
  assert.ok(port>10240);
  return port;
}

function fixture(){
  assert.equal(process.platform,'win32','Requires a Windows ConPTY host');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'side-hub-'));
  const cwd=path.join(home,'hub');
  fs.mkdirSync(cwd);
  for(const name of fs.readdirSync(src)){
    if(!name.endsWith('.js')&&!['adapters','i18n','public','package.json','app-catalog.json','consolehelper.py'].includes(name))continue;
    fs.cpSync(path.join(src,name),path.join(cwd,name),{recursive:true});
  }
  for(const name of ['llm','remote-gpu']){
    fs.cpSync(path.join(src,'plugins',name),path.join(cwd,'plugins',name),
      {recursive:true,filter:file=>fs.statSync(file).isDirectory() || file.endsWith('.js')});
  }
  const modules=path.join(src,'node_modules');
  for(const name of ['@xterm/xterm/lib/xterm.js','@xterm/xterm/css/xterm.css','@xterm/addon-fit/lib/addon-fit.js','mermaid/dist/mermaid.min.js']){
    const file=path.join(cwd,'node_modules',name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.copyFileSync(path.join(modules,name),file);
  }
  fs.writeFileSync(path.join(cwd,'config.json'),JSON.stringify({remote:'off',consoles:false,lang:'ko'}));
  const key=require('node:crypto').randomBytes(24).toString('hex');
  fs.writeFileSync(path.join(cwd,'.token'),key);
  const env={HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TEMP:home,TMP:home,
    NODE_PATH:modules,CCD_USAGE_DIR:home,CCD_USAGE_URL:'http://127.0.0.1:1'};
  for(const k of ['PATH','SystemRoot','ComSpec','PATHEXT','WINDIR','HUB_PLAYWRIGHT'])if(process.env[k])env[k]=process.env[k];
  const chromium=require(env.HUB_PLAYWRIGHT||'playwright').chromium;
  env.PLAYWRIGHT_BROWSERS_PATH=path.resolve(chromium.executablePath(),'../../..');
  const call=async(port,route,body)=>{
    const r=await fetch('http://127.0.0.1:'+port+route,{headers:{'x-token':key,'content-type':'application/json'},
      signal:AbortSignal.timeout(12000),method:body?'POST':'GET',body:JSON.stringify(body)});
    return r.json();
  };
  return {env,home,cwd,call};
}
async function wait(fn){
  for(let i=0;i<80;i++){
    const v=await fn();
    if(v)return v;
    await delay(125);
  }
  throw Error('test startup timed out');
}
module.exports={fixture,wait,port};
