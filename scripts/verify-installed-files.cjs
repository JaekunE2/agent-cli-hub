'use strict';
// Offline installer QA. Do not walk user data or add startup I/O.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=fs.realpathSync(process.argv[3]);
const manifest=fs.readFileSync(path.join(process.argv[2],'install-files.nsh'),'utf8');
const seen=new Set(),dirs=new Set();
let modules=0;
const record=/^Push "([a-f0-9]{64})\|([^"]+)"\r?\nCall CheckFile\r?\nStrCmp \$0 1 \+2\r?\nFile "payload\\([^"]+)"\r?$/gm;
for(const [,expected,name,rel] of manifest.matchAll(record)){
  const parts=rel.split('\\');
  assert(parts.pop()===name&&!/[/:]/.test(rel)&&!rel.split('\\').some(p=>!p||p==='.'||p==='..'));
  assert(!seen.has(rel.toLowerCase()),'Duplicate '+rel);
  seen.add(rel.toLowerCase());
  let dir=root;
  for(const part of parts){
    dir=path.join(dir,part);
    if(dirs.has(dir))continue;
    assert(fs.lstatSync(dir).isDirectory(),'Invalid folder '+rel);
    dirs.add(dir);
  }
  const file=path.join(dir,name);
  assert(fs.lstatSync(file).isFile(),'Invalid file '+rel);
  assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),expected,rel);
  if(parts.includes('node_modules'))modules++;
}
assert(seen.has('agent-cli-hub.exe'));
assert.equal(seen.size,manifest.match(/^File /gm)?.length,'Incomplete hash records');
console.log('Verified installed files:',seen.size,'including dependencies:',modules);
