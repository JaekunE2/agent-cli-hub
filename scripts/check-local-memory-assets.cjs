'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const {plan,hash,newAsset,newAssets}=require('./local-package.cjs');
const dir=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'hub-asset-plan-'));
const locale='hub/i18n/en.json',server='runtime/hub-server.exe',other='hub/i18n/other.json';
const memory=['memory-search','memory-sources','memory-transcripts','memory-day'].map(n=>'hub/public/'+n+'.js');
const web=newAssets.map(n=>'hub/public/'+n);
const write=(root,name,body)=>{
  const file=p.join(root,name);
  fs.mkdirSync(p.dirname(file),{recursive:true});
  fs.writeFileSync(file,body);
  return file;
};
const repo=p.join(dir,'source');
function fixture(names){
  const root=fs.mkdtempSync(p.join(dir,'package-'));
  const raw=JSON.stringify(names.map(n=>[n,[...Buffer.from(hash(write(root,n,'{}')),'hex')]]));
  write(root,'integrity.json',raw);
  write(root,'agent-cli-hub.exe','synthetic '+raw);
  return root;
}
try{
  for(const n of web)write(repo,n,'{}');
  write(repo,locale,'{"example":"translated"}');
  write(repo,other,'{"unrelated":true}');
  write(repo,'dist/native-target/local/hub-server.exe','fake server');
  const old=fixture([...web.filter(n=>!memory.includes(n)),locale,other,server]);
  a.throws(()=>plan(old,repo,'web'),/build-local\.cjs all/);
  const {changes,manifest}=plan(old,repo,'all');
  a.deepEqual(changes.map(v=>v.name).sort(),[...memory,locale,server].sort());
  const entries=new Map(JSON.parse(manifest));
  for(const {name,next,old:prior} of changes){
    a.equal(Buffer.from(entries.get(name)).toString('hex'),next);
    a.equal(prior===null,memory.includes(name));
    if(prior===null)a.equal(fs.existsSync(newAsset(old,name)),false);
  }
  a.deepEqual(plan(old,repo,'server').changes.map(v=>v.name),[server]);
  for(const include of [true,false]){
    const root=fixture([...web,other,...(include?[locale]:[])]);
    const diff=plan(root,repo,'web').changes;
    a.deepEqual(diff.map(v=>v.name),[locale]);
    a.equal(diff[0].old!==null,include);
    a.equal(newAsset(root,locale),p.join(root,locale));
  }
  for(const n of [other,'hub/public/extra.js','hub/public/../i18n/en.json','hub/plugins/en.json']){
    a.throws(()=>newAsset(old,n),/Unexpected asset/);
  }
  write(old,memory[0],'unmanaged');
  a.throws(()=>plan(old,repo,'all'),/Unmanaged package asset/);
  for(const files of [[locale],[]]){
    const packed=fixture([...web,...files,locale+'.gz']);
    a.throws(()=>plan(packed,repo,'web'),/Compressed asset/);
  }
  const linked=fixture([...web,other]);
  fs.symlinkSync(p.join(linked,'hub/i18n'),p.join(linked,'alias'),'junction');
  a.throws(()=>newAsset(p.join(linked,'alias'),locale),/Linked package path/);
  console.log('PASS synthetic memory routes, English dictionary, integrity and exact paths');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
