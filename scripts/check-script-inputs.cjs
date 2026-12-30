'use strict';
// Validate source transformations in memory without creating a payload.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {inputs,script}=require('./package-inputs.cjs');
const {serverModule,wrap}=require('./package-module.cjs');
const dir=path.resolve(process.argv[2],'ui-assets');
const embedded=new Set(fs.readdirSync(dir));
const loose=new Set(require('./loose-scripts.json'));
const assets={uiScript:name=>embedded.has(name)};
const retired=require('./installer/retire.cjs')(path.dirname(dir),assets);
const files=inputs();
const retiredModules=new Set(require('./schedule-bindings.cjs').removed.map(f=>'hub/'+f));
for(const name of ['terminal-stream-receipts','remote-rows','terminal-answer','terminal-preview'])retiredModules.add('hub/'+name+'.js');
const {nativePolicies,nativeImport}=require('./package-inputs.cjs');
for(const file of [...nativePolicies,...nativeImport])retiredModules.add(file);
for(const name of embedded)assert(files.has('hub/public/'+name),name);
const inline={'ai-usage/public/index.html':1,'hub/public/dots-app.html':2,'hub/public/index.html':1};
let wrapped=0,plain=0;
for(const file of files){
  if(/^(hub\/(public|office|plugins|adapters|convert-kit)|ai-usage|research-harness)\/.+\.html$/.test(file)){
    const blocks=readHtml(file);
    assert(blocks.length<=(inline[file]||0),'Review inline script '+file);
    for(const code of blocks)new (require('node:vm').Script)(code,{filename:file});
  }
  if(!script.test(file))continue;
  if(file.startsWith('hub/public/')&&embedded.has(file.slice(11)))continue;
  const src=require('./native-bindings.cjs')(file,fs.readFileSync(file,'utf8'));
  for(const [,id] of src.matchAll(/\brequire\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g)){
    const target=path.posix.join(path.posix.dirname(file),id.replaceAll('\\','/'));
    assert(!retiredModules.has(target)&&!retiredModules.has(target+'.js'),file+' still needs '+id);
  }
  if(serverModule(file,src)){
    const factories=[];
    new Function(wrap(file,src,factories));
    new Function('return '+factories[0]);
    wrapped++;
  }else{
    assert(loose.delete(file),'Unexpected loose script '+file);
    require('../hub/node_modules/esbuild').transformSync(src,{sourcefile:file,minify:true});
    plain++;
  }
}
assert.deepEqual([...loose],['hub/hub-core.js']);
assert.equal(require('./installer/retire.cjs')(process.cwd(),assets).length,2,
  'Files retained in the new payload must never be retired');
assert.equal(require('./installer/retire.cjs')(path.dirname(dir),{uiScript:()=>null}).length,2);
console.log({wrapped,plain,embedded:embedded.size,retired:(retired.length-2)/2});
function readHtml(file){
  return [...fs.readFileSync(file,'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m=>m[1].trim()).filter(Boolean);
}
