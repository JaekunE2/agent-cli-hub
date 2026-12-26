'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {fixture,subscription}=require('./web-push-fixture');
const manifest=require('../plugins/mobile-web/plugin.json');
const root=path.resolve(__dirname,'..');
module.exports=async function site({holdInstall=false}={}){
  const device=subscription();
  const messages=[];
  const box=fixture(async(_,req)=>{
    messages.push(device.decrypt(req.body));
    return new Response('',{status:201});
  });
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
    const send=(_,code,data)=>{
      res.writeHead(code,{'content-type':'application/json'});
      res.end(JSON.stringify(data));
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
      send(res,200,{terms:[term],live:[],consoles:[],pluginState:{mobileWeb:{push:true}}});
      return true;
    }
    if(p!=='/api/plugins/mobile-web/push')return false;
    if(req.headers['x-token']!=='fixture'){send(res,401,{});return true;}
    return box.push.handleApi(p,url,req,res,async()=>{
      let text='';for await(const chunk of req)text+=chunk;
      return JSON.parse(text);
    },send);
  });
  return {url:app.url,sub:device.sub,messages,push:box.push,async close(){box.close();await app.close();}};
};
