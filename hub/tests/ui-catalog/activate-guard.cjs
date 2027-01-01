'use strict';
module.exports=async(p,errors,base,theme)=>{
 const url=new URL(base);
 if(!['localhost','127.0.0.1'].includes(url.hostname)||!url.port||url.port==='7777')throw Error('Expected local test fixture');
 p.setDefaultTimeout(7500);
 p.on('pageerror',e=>errors.push('pageerror:'+e.name));
 p.on('console',m=>{if(m.type()==='error')errors.push('console.error')});
 p.on('dialog',d=>{p.signals.add('dialog');d.dismiss().catch(()=>{})});
 p.on('filechooser',()=>p.signals.add('filepicker'));
 p.on('download',()=>p.signals.add('download'));
 p.signals=new Set();
 await p.addInitScript(()=>{
  const events=new Set();
  window.testEvents=events;
  // Some Hub menus consume the click on document before it reaches the button.
  for(const type of ['click','input','change','keydown','toggle']){
   window.addEventListener(type,e=>{
    if(window.testTarget&&e.composedPath().includes(window.testTarget))events.add(type);
   },true);
  }
  window.open=()=>{events.add('open');return null};
  window.print=()=>events.add('print');
  Object.defineProperty(navigator,'clipboard',{value:{
   writeText:async()=>events.add('copy'),write:async()=>events.add('copy'),readText:async()=>'Example'}});
  const exec=document.execCommand.bind(document);
  document.execCommand=(cmd,...args)=>{
   if(/^(copy|cut|paste)$/i.test(cmd)){events.add(cmd);return true}
   return exec(cmd,...args)
  };
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{
   events.add('media-request');throw new DOMException('Permission refused','NotAllowedError')
  };
  if(window.speechSynthesis)window.speechSynthesis.speak=()=>events.add('speech');
 });
 await p.addInitScript(require('../voice-phase-mock.cjs'));
 await require('./mock.cjs')(p,base,theme);
 // Use the same hashed bundle as the native server for both converter and diagram editors.
 await p.route(u=>u.origin===base&&u.pathname==='/office-editor.js'&&['convert','mmd'].includes(u.searchParams.get('format')),r=>{
  const kind=new URL(r.request().url()).searchParams.get('format');
  const file=require('node:path').resolve(__dirname,'../../node_modules/.office-editors/bundles');
  const hash=require(file+'/v2.json')[kind].raw;
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Unexpected asset');
  const body=require('node:fs').readFileSync(file+'/'+hash+'.js');
  if(require('node:crypto').createHash('sha256').update(body).digest('hex')!==hash)throw Error('Wrong bundle');
  return r.fulfill({body,contentType:'text/javascript',headers:{'x-hub-editor':kind,'x-hub-office-version':'2'}});
 });
};
