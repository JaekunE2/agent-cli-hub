'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=path.resolve(process.argv[2]),root=path.join(base,'payload');
require('./check-native-payload.cjs').requireClean(root,{beforeLauncher:true});
const files=[];
function visit(dir){
  for(const d of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,d.name),name=path.relative(root,file).replaceAll('\\','/');
    if(d.isSymbolicLink())throw Error('Unexpected linked file: '+name);
    if(d.isDirectory()){visit(file);continue;}
    if(!/\.(?:js|js\.gz|exe|ps1|py|cs|html?|css|svg|wasm|json|woff2|png)$/i.test(name))continue;
    if(name==='agent-cli-hub.exe'||/\/(?:config|settings|error-mail|package-lock)\.json$/i.test(name))continue;
    const digest=crypto.createHash('sha256').update(fs.readFileSync(file)).digest();
    files.push([name,Array.from(digest)]);
  }
}
visit(root);
for(const core of [...require('./package-extras.json'),...require('./browser-vendor.cjs').names,'hub/vendor/office/v2.json','runtime/ai-usage.exe','ai-usage/public/index.html','ai-usage/public/index.en.html',
  'runtime/ptyhost.exe','runtime/research-hook.exe','runtime/verify-bib.exe','runtime/paper-review.exe','runtime/hub-server.exe','runtime/hub-import.exe','runtime/ccd.exe','hub/public/index.html']){
  if(!files.some(([name])=>name===core))throw Error('Missing required file '+core);
}
fs.writeFileSync(path.join(base,'integrity.json'),JSON.stringify(files));
console.log('Startup integrity checks:',files.length);
