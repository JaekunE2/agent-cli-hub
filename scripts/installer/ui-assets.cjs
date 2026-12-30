'use strict';
const fs=require('node:fs'),path=require('node:path');
const {transformSync}=require('../../hub/node_modules/esbuild');
const dir=path.resolve(process.argv[2],'ui-assets');
fs.mkdirSync(dir);
const index=fs.readFileSync('hub/public/index.html','utf8');
for(const [,name] of index.matchAll(/<script\s+src="\/([\w.-]+\.js)"/g)){
  const file='hub/public/'+name;
  // These modules are also loaded directly by the Node server.
  if(['xterm.js','addon-fit.js','addon-unicode11.js'].includes(name))continue;
  if(!fs.lstatSync(file).isFile())throw Error('Missing UI file '+file);
  if(['sw.js','terminal-chat-controls.js','gpu-time.js','project-run-visibility.js'].includes(name))continue;
  const src=fs.readFileSync(file,'utf8');
  const code=transformSync(src,{sourcefile:file,charset:'utf8',minify:true,legalComments:'eof',sourcemap:false}).code;
  fs.writeFileSync(path.join(dir,name),code);
}
if(!fs.existsSync(path.join(dir,'app.js')))throw Error('Missing Hub UI');
console.log('Embedded scripts:',fs.readdirSync(dir).length);
