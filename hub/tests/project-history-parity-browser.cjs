'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const suites=['cards','snapshot','create','timeline','runs'];
const selected=process.argv.slice(2);
for(const name of selected)a.ok(suites.includes(name));
const cases=(selected.length?selected:suites).map(name=>[name,require('./project-history-parity-'+name+'.cjs')]);
const widths=[1280,390];
function seed(dir){
  process.env.CCD_USAGE_DIR=dir;
  const projects=[],links={},root=path.join(dir,'versions');
  fs.writeFileSync(dir+'/config.json',JSON.stringify({versionStorageDir:root}),{flag:'wx'});
  for(const [name,action] of cases)for(const width of widths){
    const id=name+'-'+width,cwd=path.join(dir,id);
    fs.mkdirSync(cwd);
    const item={id,cwd,name:'Demo '+id,goal:'Fixture',agent:'codex',termIds:[],tasks:[],revision:1};
    action.seed(item,links);
    projects.push(item);
  }
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects,links,hidden:['hidden-run']}));
  return {projects,root};
}
require('./phase-fixture.cjs')(seed,async({data,open,server,post})=>{
  for(const [name,action] of cases)for(const width of widths){
    const id=name+'-'+width,item=data.projects.find(v=>v.id===id),mobile=width===390;
    const p=await open(width,async p=>{
      await p.route('**/api/term/chat-queue*',r=>r.fulfill({json:{items:[]}}));
      await p.route('**/api/projects/accounts?*',r=>r.fulfill({json:{accounts:[]}}));
      await p.route('**/api/local-llm/servers*',r=>r.fulfill({json:{servers:[]}}));
      await action.setup?.(p,item);
    },mobile);
    async function read(){
      const r=await server.api('projects?board='+id);
      a.equal(r.status,200);
      return (await r.json()).projects.find(project=>project.id===id);
    }
    const go=(tab='board',version='')=>p.evaluate(args=>openProject(...args),[id,tab,version]);
    const use=el=>mobile?el.tap():el.press('Enter');
    await action.test({p,id,width,read,post,server,go,use,a,item,root:data.root});
    a.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await p.close();
    console.log('PASS project parity',name,width);
  }
  a.deepEqual((await (await server.api('overview')).json()).terms,[]);
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
