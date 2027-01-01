'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const phase=require('./phase-fixture.cjs');
const seed=dir=>require('../../scripts/native-history-data.cjs')(dir,true);

test('branch view includes older links, respecting hidden and agent filters',()=>phase(dir=>{
  const {id,cli}=seed(dir),source=fs.readFileSync(cli,'utf8');
  for(let n=1;n<=4;n++){
    const time=new Date(Date.now()-n*60000),file=cli.replace(id(1),id(n));
    fs.writeFileSync(file,source.replace('2026-12-01T10:00:00Z',time.toISOString()));
    fs.utimesSync(file,time,time);
  }
  fs.mkdirSync(dir+'/.claude/projects/demo',{recursive:true});
  fs.writeFileSync(dir+'/.claude/projects/demo/'+id(5)+'.jsonl','{"type":"user","message":{"content":"sample"}}\n');
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[],hidden:[id(4)]}));
  fs.writeFileSync(dir+'/.branches.json',JSON.stringify({
    branches:[3,4,5].map(i=>({childSessionId:id(i),parentSessionId:id(2)}))
  }));
  return id;
},async({server,data:id})=>{
  async function list(q){
    const r=await server.api('recent?n=1&agent=codex'+q);
    a.equal(r.status,200);
    return (await r.json()).sessions.map(v=>v.sessionId);
  }
  a.deepEqual(await list(''),[id(1)]);
  a.deepEqual(await list('&branches=1'),[id(1),id(2),id(3)]);
}));

test('active local chat cannot be deleted and stale send cannot restore deleted JSON',()=>
  require('./w1-visual-local.cjs')(async({dir,id,post,server,finish,submit})=>{
    const file=dir+'/data/structured-chat/'+id+'.json';
    const hide=()=>post('recent/hide',{id});
    a.equal((await hide()).status,409);
    a.ok(fs.existsSync(file));
    const chat=await finish();
    const result=await hide();
    a.equal(result.status,200);
    a.equal((await result.json()).deletedLocal,true);
    a.equal((await server.api('structured-chat?id='+id)).status,404);
    a.deepEqual((await (await server.api('structured-chat?agent=local')).json()).chats,[]);
    a.ok(JSON.parse(fs.readFileSync(dir+'/data/projects.json')).hidden.includes(id));
    a.equal((await submit('Stale send',chat.revision)).status,404);
    a.ok(!fs.existsSync(file));
  }));

test('only a verified, exited terminal may delete its history',require('./w1-visual-close.cjs'));
test('internal runs are hidden while named and pinned chats survive',require('./w1-visual-internal.cjs'));
