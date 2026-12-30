'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bib 한글 '));
const exe=path.resolve(process.argv[2]||'dist/native-target/release/verify-bib.exe');
function check(src,code,...args){
  fs.writeFileSync(path.join(dir,'refs.bib'),src);
  const result=spawnSync(exe,['refs.bib',...args],{cwd:dir,encoding:'utf8'});
  assert.equal(result.status,code,result.stderr+result.stdout);
  assert.equal(fs.readFileSync(path.join(dir,'refs.bib'),'utf8'),src);
  return result.stdout;
}
try{
  check('',2);
  check('@misc{k,title={Oops}',2);
  check('@misc{../bad,title={Unsafe}}',2,'--abstracts','papers');
  check('@misc{k,year=2021}',2,'--json','refs.bib');
  assert.match(check('@misc{k,year=2021}',1,'--json','out.json'),/0\/1 verified/);
  const report=()=>JSON.parse(fs.readFileSync(path.join(dir,'out.json'),'utf8')).results[0];
  assert.equal(report().key,'k');
  assert.equal(report().ok,false);
  if(process.argv.includes('--live')){
    console.log(check('@article{attention,title={Attention Is All You Need},eprint={1706.03762}}',
      0,'--json','out.json','--abstracts','papers'));
    assert.equal(report().ok,true);
    assert.equal(report().hasAbstract,true);
    assert.ok(fs.statSync(path.join(dir,'papers/attention.txt')).size>100);
    console.log('Live verification via',report().via);
  }
  console.log('verify-bib CLI OK');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
