'use strict';
const fs=require('node:fs');
const path=require('node:path');
const contract=require('./web-push-contract.cjs');
const manifest=require('../plugins/mobile-web/plugin.json');
const root=path.resolve(__dirname,'..');
module.exports=async function site({holdInstall=false}={}){
  const device=contract(),errors=[];
  const base='/plugins/mobile-web/';
  const tags=manifest.scripts.map(f=>'<script src="'+base+f+'"></script>').join('\n');
  const html=fs.readFileSync(root+'/public/index.html','utf8').replace('<!--plugins-->',tags);
  const term={id:'7',title:'Private session',agent:'codex',status:'idle',exited:null,cwd:'D:/demo'};
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const p=url.pathname.replace(/^\/h\/[a-z0-9-]+(?=\/)/i,'');
    if (p==='/sw.js') {
      res.writeHead(200,{'content-type':'application/javascript'});
      res.end(fs.readFileSync(root+'/public/sw.js'));
      return true;
    }
    const send=(code,data)=>{
      res.writeHead(code,{'content-type':'application/json'});
      res.end(JSON.stringify(data));
      return true;
    };
    if(p==='/') { res.setHeader('content-type','text/html;charset=utf-8');res.end(html);return true; }
    if(p.startsWith(base) && [...manifest.scripts,...manifest.assets].includes(p.slice(base.length))){
      res.writeHead(200,{'content-type':'application/javascript','service-worker-allowed':'/'});
      // Reproduce an installed push worker waiting behind the navigation worker.
      if(holdInstall && p===base+'sw.js') res.write(
        'const activatePush=self.skipWaiting.bind(self);self.skipWaiting=async()=>{self.skipWaiting=activatePush;};\n'
      );
      res.end(fs.readFileSync(root+p));
      return true;
    }
    if(p==='/api/overview'){
      return send(200,{terms:[term],live:[],consoles:[],pluginState:{mobileWeb:{push:true}}});
    }
    if(p!=='/api/plugins/mobile-web/push')return false;
    return device.request(req,send);
  });
  async function context(browser,options){
    const ctx=await browser.newContext(options);
    ctx.on('weberror',e=>errors.push(e.error().name));
    await ctx.route('**/*',r=>{
      if(new URL(r.request().url()).origin===app.url)return r.continue();
      errors.push('external request');
      return r.abort();
    });
    return ctx;
  }
  const open=async(...args)=>(await context(...args)).newPage();
  async function close(){
    await app.close();
    require('node:assert/strict').deepEqual(errors,[]);
  }
  return {url:app.url,...device,context,open,close};
};
