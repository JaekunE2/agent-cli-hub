'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const git=execFileSync(process.platform==='win32'?'where.exe':'which',['git'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0];
process.env.GIT_CONFIG_NOSYSTEM='1';
process.env.GIT_CONFIG_GLOBAL=process.platform==='win32'?'NUL':'/dev/null';
const title='review-long-session-label-'.repeat(2);
function seed(dir){
  const data=require('./memory-fixture.cjs')(dir);
  data.other=path.join(dir,title+'repository');
  fs.mkdirSync(data.other);
  for(const [cwd,name] of [[data.cwd,'first'],[data.other,'second']]){
    execFileSync(git,['init','-q','--template=','-b',title+name,cwd],{windowsHide:true});
    const src=path.join(cwd,'src');fs.mkdirSync(src);
    fs.writeFileSync(path.join(src,title+name+'.js'),'export function scope(){return 1}\n');
    fs.writeFileSync(path.join(cwd,'index.js'),'import {scope} from "./src/'+title+name+'.js";\nscope();\n');
  }
  return data;
}
require('./phase-fixture.cjs')(seed,async({data,open})=>{
  for(const width of [1280,390]){
    const touch=width<760;
    const p=await open(width,page=>page.emulateMedia({reducedMotion:'reduce'}),touch);
    const l=s=>p.locator(s).first(),hit=s=>touch?l(s).tap():l(s).press('Enter'),key=k=>p.keyboard.press(k);
    await p.locator('#hubSplash').waitFor({state:'detached'});
    await p.evaluate(async({a,b,cwd,other})=>{
      if(innerWidth===1280)await workspaceRequest(folderEndpoint('session:codex:'+b),
        {method:'PUT',body:{revision:0,primaryCwd:other,referenceDirs:[cwd]}});
      await refreshRecent();await select({kind:'home'});
    },{a:data.a,b:data.b,cwd:data.cwd,other:data.other});
    await p.route('**/api/fs/**',r=>r.fulfill({json:{current:data.other,dirs:[],drives:[],quick:[]}}));
    await p.route(/\/api\/remote(?:[/?]|$)/,r=>r.fulfill({json:{error:'QA offline'}}));
    const choose=id=>p.evaluate(id=>select({kind:'recent',id},'chat',true),id);
    const check=require('./astra-drawers-theme.cjs');
    const ui={p,l,hit,key,choose,data,touch,check};
    await require('./astra-drawers-git.cjs')(ui);
    await require('./astra-drawers-map.cjs')(ui);
    await require('./astra-drawers-shell.cjs')(ui);
    console.log('PASS drawers',width);
  }
},{gitDir:path.dirname(git)}).catch(e=>{console.error(e);process.exitCode=1});
