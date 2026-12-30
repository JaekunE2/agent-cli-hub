'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,dir,id})=>{
  const backup=b=>api('session/backup',b);
  const {folder}=await backup();
  const save=async(n,key,expected)=>{
    const file=path.join(dir,key);
    const raw=fs.readFileSync(file);
    const result=await api('recent/hide',{id:id(n)});
    a.ok(result.deletedCli&&!result.cleanupPending,JSON.stringify(result));
    const saved=(await backup({action:'list'})).find(r=>r.id===id(n));
    const data=fs.readFileSync(path.join(folder,'Hub Session Backups',saved.name));
    a.deepEqual(require('node:zlib').gunzipSync(data),raw);
    a.ok(!fs.existsSync(file));
    const v=await backup({action:'preview',name:saved.name});
    a.equal(v.id,id(n));
    a.deepEqual(v.rows.map(r=>r.text),expected);
    a.ok(!fs.existsSync(file));
  };
  await save(5,'.claude/projects/demo/'+id(5)+'.jsonl',['hello','world']);
  const verify=require('./native-session-agy-delete.cjs')(dir,id);
  await save(6,'.gemini/antigravity/brain/'+id(6)+'/.system_generated/logs/transcript.jsonl',['question','answer']);
  verify();
  const codexHome=path.join(dir,'.codex');
  const codexLine=(role,text)=>JSON.stringify({type:'response_item',timestamp:'2026-12-01T10:00:00Z',
    payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n';
  const codexBody=JSON.stringify({type:'session_meta',payload:{cwd:'private-folder',source:'cli'}})+'\n'+
    codexLine('user','codex q')+codexLine('assistant','codex a');
  const writeCodex=(rel)=>{
    const file=path.join(dir,rel);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,codexBody);
  };
  const s7='.codex/sessions/2026/12/01/rollout-test-'+id(7)+'.jsonl';
  const s8='.codex/archived_sessions/2026/12/01/rollout-test-'+id(8)+'.jsonl';
  writeCodex(s7);
  writeCodex(s8);
  const idxFile=path.join(codexHome,'session_index.jsonl');
  fs.writeFileSync(idxFile,[
    JSON.stringify({id:id(7),title:'erase-7'}),
    JSON.stringify({id:id(8),title:'erase-8'}),
    JSON.stringify({id:id(9),title:'keep-9'}),
  ].join('\n')+'\n');
  const dbFile=path.join(codexHome,'state_1.sqlite');
  const {DatabaseSync}=require('node:sqlite');
  let db=new DatabaseSync(dbFile);
  try{
    db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT)');
    const ins=db.prepare('INSERT INTO threads (id, title) VALUES (?, ?)');
    ins.run(id(7),'erase-7');
    ins.run(id(8),'erase-8');
    ins.run(id(9),'keep-9');
  }finally{db.close()}
  // Wait past the 3s catalog cache TTL so newly written Codex files are discovered.
  await new Promise(r=>setTimeout(r,3200));
  await save(7,s7,['codex q','codex a']);
  await save(8,s8,['codex q','codex a']);
  const keptIdx=fs.readFileSync(idxFile,'utf8').trim().split(/\r?\n/);
  a.equal(keptIdx.length,1);
  a.ok(keptIdx[0].includes(id(9)));
  db=new DatabaseSync(dbFile);
  try{
    const rows=db.prepare('SELECT id FROM threads ORDER BY id').all().map(r=>r.id);
    a.deepEqual(rows,[id(9)]);
  }finally{db.close()}
  console.log('PASS on-delete auto-backup and preview preserve Claude, AGY, and Codex (including archived_sessions) IDs without creating sessions');
};
