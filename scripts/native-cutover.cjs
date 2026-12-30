'use strict';
const fs=require('node:fs');
const read=file=>fs.readFileSync(file,'utf8');
function inspect(status){
  const checks=[
    ['desktop/src/backend.rs',/\.arg\(dir\.join\("server\.js"\)\)|"node\.exe"/,'Node server'],
    ['scripts/pack-hub.cjs',/compile-hub\.cjs|hub-core\.js/,'JS bytecode'],
    ['scripts/package-desktop.ps1',/runtime\/node\.exe|scripts\/bytecode/,'Node runtime'],
    ['scripts/native-core/build.rs',/include_str!.*file:/,'embedded JS assets'],
    ['scripts/release-manifest.cjs',/runtime\/(?:node\.exe|hub-native\.node|[^']*\.jsc)|hub\/(?:server|hub-core)\.js/,'legacy runtime manifest'],
  ];
  const pending=checks.filter(([file,test])=>test.test(read(file))).map(row=>row[2]);
  const launcher=read('desktop/src/backend.rs');
  if(!launcher.includes('#[cfg(hub_packaged)]\n    let mut command = native_command(dir)?;') &&
     !launcher.includes('#[cfg(hub_packaged)]\r\n    let mut command = native_command(dir)?;'))
    pending.push('Native launcher binding');
  if(!read('desktop/build.rs').includes('cargo:rustc-cfg=hub_packaged')||
     !read('scripts/release-manifest.cjs').includes("'runtime/hub-server.exe'")||
     !read('scripts/package-desktop.ps1').includes('dist/native-target/release/hub-server.exe'))
    pending.push('Native server delivery');
  const {pendingScripts}=require('./package-inputs.cjs');
  const counts=new Map();
  const scripts=status?.pending||pendingScripts();
  for(const path of scripts){
    const area=path.split('/').slice(0,path.startsWith('hub/')&&path.split('/').length>2?2:1).join('/');
    counts.set(area,(counts.get(area)||0)+1);
  }
  for(const [area,n] of counts)pending.push(area+' ('+n+' JS inputs)');
  return pending;
}
function progress(){
  const status=require('./package-inputs.cjs').scriptStatus();
  const areas={};
  for(const path of status.pending){
    const [name,sub,file]=path.split('/');
    const area=name==='hub'&&file?sub:name;
    areas[area]=(areas[area]||0)+1;
  }
  return {...status,pending:status.pending.length,areas,
    blockers:inspect(status).filter(row=>!row.endsWith(' JS inputs)'))};
}
function blockers(){return inspect()}
module.exports=blockers;
module.exports.progress=progress;
if(require.main===module){
  process.chdir(require('node:path').resolve(__dirname,'..'));
  if(process.argv.includes('--counts'))return console.log(JSON.stringify(progress()));
  const pending=blockers();
  if(pending.length){
    console.error('Rust migration incomplete: '+pending.join(', '));
    process.exitCode=1;
  }
}
