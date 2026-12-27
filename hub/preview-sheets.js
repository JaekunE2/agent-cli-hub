'use strict';
const fs=require('node:fs/promises');
const {asset,digest}=require('./preview-site');

module.exports=function sheets(page,site){
  const seen=new Map();
  page.on('response',response=>{
    if(response.request().resourceType()!=='stylesheet'||response.status()!==200)return;
    const url=new URL(response.url());
    if(url.origin!==site.origin || !/\.css$/i.test(url.pathname))return;
    if(seen.size>=64)seen.delete(seen.keys().next().value);
    seen.set(url.href,response.body().then(b=>digest(b)).catch(()=>null));
  });
  async function matching(){
    const items=new Map();
    const hrefs=await page.evaluate(()=>Array.from(document.styleSheets)
      .filter(s=>!s.disabled && !s.ownerNode?.integrity && (!s.media.mediaText || s.media.mediaText==='all'))
      .map(s=>s.href).filter(Boolean).slice(0,64));
    for(const href of hrefs){
      try {
        const version=await seen.get(href);
        if(!version)continue;
        const url=new URL(href);
        if(url.origin!==site.origin)continue;
        const name=decodeURIComponent(url.pathname.slice(1));
        if(!/\.css$/i.test(name))continue;
        const {file}=await asset(site.root,name);
        if((await fs.stat(file)).size>2*1024*1024 || digest(await fs.readFile(file))!==version)continue;
        items.set(name,{file,version,href});
      }catch{ /* A generated stylesheet may have no matching source file. */ }
    }
    return items;
  }
  return {matching,updated:(href,version)=>seen.set(href,version)};
};
