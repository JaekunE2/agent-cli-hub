'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),audit=require('./check-native-payload.cjs');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-audit-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'agent-cli-hub.exe'),'fixture');
  return dir;
}
test('static files and launcher pass',t=>{
  const dir=fixture(t);
  fs.writeFileSync(path.join(dir,'index.html'),'<main>위키</main>');
  assert.deepEqual(audit(dir),{counts:{},sample:[]});
});
test('mixed case, runtime, nested modules, maps and inline handlers are blocked',t=>{
  const dir=fixture(t);
  const sub=path.join(dir,'plugins','NODE_MODULES','nested');
  fs.mkdirSync(sub,{recursive:true});
  for(const name of ['app.JS','lib.cJs','ui.MJS','x.ts','x.JSX','x.js.map','node.exe','hub-core.jsc','hub.node'])
    fs.writeFileSync(path.join(sub,name),'');
  fs.writeFileSync(path.join(sub,'x.SVG'),'<svg onload="test()">');
  fs.writeFileSync(path.join(sub,'x.htm'),'<script src="external"></script>');
  assert.deepEqual(audit(dir).counts,{dependencies:1,javascript:3,otherSources:2,maps:1,runtime:3,activeMarkup:2});
});
test('a junction is reported without traversing the target',t=>{
  const dir=fixture(t);
  const other=fixture(t);
  fs.writeFileSync(path.join(other,'outside.js'),'');
  const link=path.join(dir,'linked');
  fs.symlinkSync(other,link,'junction');
  try{
    assert.deepEqual(audit(dir).counts,{links:1});
    assert.throws(()=>audit(link),/Invalid payload/);
  }finally{fs.unlinkSync(link)}
});
