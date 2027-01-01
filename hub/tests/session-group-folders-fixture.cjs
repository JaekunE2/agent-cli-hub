'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');

function seed(dir){
  const assignments={},logs=path.join(dir,'.codex','sessions');
  const folder=name=>path.join(dir,name);
  const [source,defaultDir,shared]=['Original','기본 폴더','기존 세션도 적용'].map(folder);
  for(const d of [logs,source,defaultDir,shared])fs.mkdirSync(d,{recursive:true});
  function session(group){
    const id=randomUUID();
    assignments['sid:'+id]=group;
    const rows=[{type:'session_meta',payload:{id,cwd:source,source:'cli'}},
      {type:'response_item',timestamp:new Date().toISOString(),payload:{type:'message',
        role:'user',content:[{type:'input_text',text:'Group fixture '+id.slice(0,8)}]}}];
    fs.writeFileSync(path.join(logs,'rollout-'+id+'.jsonl'),rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
    return id;
  }
  const groups=['desk','touch','other'].map(id=>({id,name:'Team '+id}));
  const pair=id=>[session(id),session(id)];
  const data={source,defaultDir,shared,desk:pair('desk'),touch:pair('touch'),other:session('other')};
  fs.writeFileSync(folder('session-groups.json'),JSON.stringify({version:1,groups,assignments,groupOrders:{}}));
  return data;
}

async function guard(page){
  // Exercise the web picker without inspecting host folders or launching a native session.
  await page.route('**/api/fs/dirs*',r=>r.fulfill({json:{
    current:new URL(r.request().url()).searchParams.get('path'),dirs:[],quick:[]
  }}));
  await page.route(/\/api\/(fs\/pick-dir|term\/(new|external|send|launch))\b/,r=>r.abort());
}

async function conflict(p,{main,q,use},attempt,stored){
  await main.fill(attempt);
  // Reject exactly one save before it reaches the server, keeping real browser errors visible.
  await p.evaluate(()=>{
    const original=window.fetch;
    window.fetch=async(input,opts)=>{
      if(opts?.method!=='PUT'||!String(input).endsWith('/folders'))return original(input,opts);
      window.fetch=original;
      return Response.json({error:'Fixture conflict',code:'REVISION_CONFLICT'},{status:409});
    };
  });
  await use(q('save'));
  await q('error').filter({hasText:/\S/}).waitFor();
  a.equal(await main.inputValue(),attempt);
  a.ok(await q('save').isDisabled());
  await use(q('reload'));
  await p.waitForFunction(v=>document.querySelector('[data-group-folder-main]')?.value===v,stored);
}

async function picker(p,{main,q,use},next,choose=false){
  const initial=await main.inputValue(),path=p.locator('#fpPathIn');
  await use(q('pick'));
  await path.fill(next);
  if(choose)await use(p.locator('#fpSelectBtn'));
  else await path.press('Escape');
  await path.waitFor({state:'detached'});
  await p.locator('[data-group-folder-main]:enabled').waitFor();
  a.equal(await main.inputValue(),choose?next:initial);
}

module.exports={seed,guard,conflict,picker};
