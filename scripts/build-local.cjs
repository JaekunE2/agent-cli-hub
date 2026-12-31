'use strict';
const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process');
const {plan,hash,safe}=require('./local-package.cjs');
const repo=p.resolve(__dirname,'..');
const args=process.argv.slice(2),target=args.shift();
if(!['web','server','launcher','importer','all'].includes(target)||args.some(x=>!['--apply','--restart'].includes(x))||
   (args.includes('--restart')&&!args.includes('--apply')))throw Error('web|server|launcher|importer|all [--apply [--restart]]');
process.chdir(repo);
const main=p.basename(p.dirname(repo))==='.hub-worktrees'?p.resolve(repo,'../..'):repo;
const root=p.resolve(process.env.HUB_INSTALL_DIR||p.join(main,'../Agent CLI Hub_Rust'));
const cache=p.resolve(process.env.HUB_DESKTOP_TARGET||p.join(main,'desktop/target'));
const dist=p.join(repo,'dist/local-build');
fs.mkdirSync(dist,{recursive:true});
const lock=p.join(root,'.hub-build.lock');
fs.mkdirSync(lock);
const run=(exe,...a)=>cp.execFileSync(exe,a,{windowsHide:true,stdio:'inherit'});
const ps=(file,...a)=>run('powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/'+file,...a);
let tmp;
try{
  tmp=fs.mkdtempSync(p.join(dist,'tmp-'));
  process.env.TEMP=process.env.TMP=tmp;
  const exe=safe(root,'agent-cli-hub.exe');
  run(exe,'--verify-package');
  const prior=[exe,p.join(root,'integrity.json')].map(hash);
  if(['server','all'].includes(target))ps('build-fast.ps1','-Target','server','-LocalServer');
  if(['importer','all'].includes(target))ps('build-fast.ps1','-Target','importer','-LocalServer');
  const {changes,manifest}=plan(root,repo,target);
  const file=p.join(dist,'integrity.json');
  if(!fs.existsSync(file)||!fs.readFileSync(file).equals(manifest))fs.writeFileSync(file,manifest);
  if(changes.length||target!=='web'){
    const built=require('./local-launcher.cjs')(repo,cache,file,run);
    for(const [i,source] of [built,file].entries()){
      const next=hash(source);
      if(next!==prior[i])changes.push({name:p.basename(source),old:prior[i],next,source});
    }
  }
  console.log('Delta:',changes.map(f=>f.name).join(', ')||'none');
  if(args.includes('--apply')){
    if(changes.length)require('./local-swap.cjs')(root,changes,()=>run(exe,'--verify-package'));
    if(args.includes('--restart')&&target!=='web')ps('local-activate.ps1','-Root',root,'-Target',target==='importer'?'launcher':target);
  }
}finally{
  if(tmp)fs.rmSync(tmp,{force:true,recursive:true});
  fs.rmdirSync(lock);
}
