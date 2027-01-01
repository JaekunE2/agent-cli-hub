'use strict';
const a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
require('./phase-fixture.cjs')(cwd=>{
  const card=(id,title)=>({id,title,stage:'planned',detail:'Inspect',after:[],termId:''});
  const project={id:'parity',revision:1,name:'Test',goal:'Check',agent:'codex',termIds:[],cwd,
    autoModel:true,model:'saved-model',tasks:[card('one','Manual'),{...card('choice','Example'),
      aiChoice:{agent:'codex',model:'alpha',effort:'high',reason:'여러 모듈의 상태 일치 검증'}}]};
  require('node:fs').writeFileSync(cwd+'/data/projects.json',JSON.stringify({projects:[project],links:{}}));
  return project.id;
},async({open,server,data:id,post})=>{
  const board=async()=>(await(await server.api('projects?board='+id)).json()).projects.find(p=>p.id===id);
  for(const width of [1280,390]){
    const requests=[];
    const p=await open(width,async p=>p.on('request',r=>requests.push([r.method(),new URL(r.url()).pathname])),width<500);
    const ready=async()=>{
      await p.waitForFunction(()=>booted);
      await p.evaluate(id=>openProject(id,'board'),id);
      await p.locator('.pj-task[data-task=one]').waitFor();
    };
    await ready();
    const menu=async name=>{
      await p.locator('#projectMore').click();
      await p.getByRole('menuitem',{name,exact:true}).click();
    };
    const ctx={p,menu,ready,id,board,server,post,requests,a,width};
    for(const key of ['wiki','options','harness']){
      if(process.argv[2]&&process.argv[2]!==key)continue;
      await require('./project-parity-'+key+'.cjs')(ctx);
      console.log('PASS',key,width);
    }
    a.ok(!requests.some(([verb,path])=>verb==='POST'&&['/api/term/new','/api/projects/leader'].includes(path)));
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.close();
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
