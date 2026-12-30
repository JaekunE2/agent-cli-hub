'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const file='hub/routes-workspace-prefs.js',load=require('node:module').createRequire(path.resolve(file));
const mod={exports:{}},native={exports:{}};
process.dlopen(native,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const src=require('./native-bindings.cjs')(file,fs.readFileSync(file,'utf8'));
assert(!src.includes("require('./ui-layout')"));
assert(src.includes('.layoutMerge('));
new Function('module','require',src)(mod,id=>id==='../runtime/hub-native.node'?native.exports:load(id));
for(const {createWorkspacePrefs} of [require('../'+file),mod.exports]){
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-preferences-'));
  try{
    const service=createWorkspacePrefs({baseDir});
    const patch={motion:'standard',style:'sakuga',desktopLayout:{'ach-side-width':300}};
    const first=service.saveUiPrefs(patch);
    assert.equal(first.style,'sakuga');
    assert.equal(first.desktopLayout['ach-side-width'],'300');
    assert.equal(service.saveUiPrefs(patch),first);
    const disk=path.join(baseDir,'data/ui-prefs.json');
    fs.writeFileSync(disk,'broken');
    const retry=createWorkspacePrefs({baseDir});
    assert.throws(()=>retry.saveUiPrefs(patch));
    assert.equal(fs.readFileSync(disk,'utf8'),'broken');
    fs.writeFileSync(disk,'{"theme":"light"}');
    assert.equal(retry.saveUiPrefs(patch).theme,'light');
  }finally{fs.rmSync(baseDir,{recursive:true,force:true})}
}
console.log('Development and native preference bridges passed');
