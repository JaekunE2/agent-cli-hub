'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {once}=require('node:events'),{spawn}=require('node:child_process');

module.exports=async({host,cwd})=>{
  const root=path.resolve(process.env.HUB_STAGED_CHECK?path.join(process.env.HUB_DESKTOP_TARGET||'desktop/target','release'):'dist/dev-window-target/debug');
  const builds=[];
  for(const name of ['deps','build/agent-cli-hub']){
    const folder=path.join(root,name);
    if(!fs.existsSync(folder))continue;
    const dirs=name==='deps'?[folder]:fs.readdirSync(folder).filter(hash=>/^[a-f0-9]+$/.test(hash))
      .map(hash=>path.join(folder,hash,'out'));
    for(const dir of dirs)if(fs.existsSync(dir))for(const f of fs.readdirSync(dir)){
      if(/^agent_cli_hub(?:-[a-f0-9]+)?\.exe$/i.test(f))builds.push(path.join(dir,f));
    }
  }
  builds.sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs);
  assert(builds.length,'Build desktop test with -Checks window first');
  assert(path.basename(cwd).startsWith('native-ui-')&&host.port>10000);
  const env={USERPROFILE:cwd,HOME:cwd,LOCALAPPDATA:cwd,APPDATA:cwd,TEMP:cwd,TMP:cwd,
    WEBVIEW2_USER_DATA_FOLDER:path.join(cwd,'webview'),CCD_PORT:String(host.port),ACH_LANG:'ko'};
  for(const k of ['SystemRoot','ComSpec','Path','WINDIR'])env[k]=process.env[k];
  const child=spawn(builds[0],['--ignored','--exact','window_smoke::dashboard::native_board','--nocapture'],
    {env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',buf=>{output+=buf});
  const [code]=await once(child,'close');
  for(const line of output.split(/\r?\n/)){
    if(/^(Passed: desktop|Window test:|test result:|thread )/.test(line))console.log(line.split('?')[0].slice(0,154));
  }
  assert.equal(code,0);
  assert(output.includes('Passed: desktop task')&&output.includes('Passed: desktop Goal reload'));
};
