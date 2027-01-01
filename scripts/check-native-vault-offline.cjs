'use strict';
// Existing Windows toolchain only. Exit 2 = prerequisite missing, never a pass.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const tests=['autofix::tests::installed_auto_gate','evaluate::tests::installed_creator','merged::installed_merged']
  .map(t=>'snippets::catalog::check::'+t);
function need(ok,message){if(!ok)throw Object.assign(Error(message),{skip:true})}
function binary(){
  const root=path.resolve(__dirname,'../dist/native-target/debug');
  const candidates=fs.globSync(['build/hub_core/*/out/hub_server-*.exe','deps/hub_server-*.exe'],{cwd:root})
    .filter(f=>/^hub_server-[a-f0-9]+\.exe$/.test(path.basename(f)))
    .map(f=>path.join(root,f)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs);
  need(candidates.length,'Rust 서버 테스트 실행 파일 없음 · scripts/build-fast.ps1 -Target server -Test');
  return candidates[0];
}
function run(){
  need(process.platform==='win32'&&fs.mkdtempDisposableSync,'Windows 및 Node 24.4 이상 필요');
  const exe=binary(),fixture=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'hub-skill-qa-'));
  try{
    const dir=fixture.path;
    const env={HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,TEMP:dir,TMP:dir,
      UV_CACHE_DIR:path.join(dir,'cache'),UV_OFFLINE:'1',UV_PYTHON_DOWNLOADS:'never'};
    for(const k of ['SystemRoot','ComSpec','WINDIR','PATHEXT'])env[k]=process.env[k];
    env.Path=process.env.PATH.split(';').filter(d=>path.isAbsolute(d)&&!d.includes('WindowsApps')).join(';');
    for(const tool of ['python.exe','uvx.exe'])need(env.Path.split(';').some(d=>fs.existsSync(path.join(d,tool))),tool+' 없음');
    require('./native-vault-offline-cache.cjs')(env,need);
    const out=spawnSync(exe,['--ignored','--test-threads=1','--exact',...tests],
      {cwd:dir,env,encoding:'utf8',windowsHide:true});
    if(out.error)throw out.error;
    for(const name of tests){
      const ok=out.stdout.includes('test '+name+' ... ok');
      console.log(ok?'PASS':'FAIL',name);
      if(!ok)process.exitCode=1;
    }
    if(out.stdout.includes('creator::ready()'))console.error('Python·PyYAML 확인 필요');
    if(out.stdout.includes('"NVIDIA SkillEvaluator"]'))console.error('NVIDIA 오프라인 실행 환경 확인 필요');
    if(out.status!==0)process.exitCode=1;
  }finally{fixture.remove()}
}
try{run()}catch(e){
  console.error(e.skip?'SKIP '+e.message:'FAIL offline fixture '+(e.code||e.name));
  process.exitCode=e.skip?2:1;
}
