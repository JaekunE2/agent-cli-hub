'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
process.env.ACH_LANG='ko';
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';

function seed(dir){
  const sid=require('node:crypto').randomUUID();
  const files={html:'<!doctype html><style>body{margin:0;height:1800px}p{margin:0;height:56px}</style><p id="headline">Preview</p><input value="omit-field">',
    svg:'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240"><rect width="360" height="240" fill="white"/></svg>'};
  const items=Object.entries(files).map(([ext,body])=>{
    const name='preview.'+ext,file=path.join(dir,name);
    fs.writeFileSync(file,body);
    return {path:file,name,kind:ext==='html'?'html':'image',ext};
  });
  const pinned=items.map(({path})=>({path,addedAt:33}));
  fs.writeFileSync(path.join(dir,'artifacts-store.json'),JSON.stringify({[sid]:{pinned,hidden:[]}}));
  return {sid,items,files};
}
require('./phase-fixture.cjs')(seed,async({data:{sid,items,files},open,server})=>{
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    await p.route('**/api/term/**',r=>r.abort());
    await p.evaluate(()=>{
      window.copies=[];
      window.copyText=text=>window.copies.push(text);
      window.sendAreaReviewInChat=async(text,target)=>{
        window.attempts.push({text,id:target.id});
        if(window.attempts.length===1)throw Object.assign(Error('fixture send failed'),{delivery:'not-sent'});
      };
    });
    for(const item of items){
      await p.evaluate(({sid,item})=>{
        window.attempts=[];
        return openArtifact(sid,item,undefined,{kind:'recent',id:sid});
      },{sid,item});
      const d=p.locator('dialog.artifact-preview');
      if(item.kind==='html')await require('./preview-parity-context.cjs')(p,item,true);
      else await d.locator('img').first().evaluate(img=>img.decode());
      await require('./preview-parity-regions.cjs')({p,d,item,sid,server,width});
      await d.locator('#avClose').click();
      a.equal(fs.readFileSync(item.path,'utf8'),files[item.ext]);
    }
    await p.evaluate(({sid,item})=>{
      const rootEl=document.body.appendChild(document.createElement('div'));
      rootEl.style.cssText='position:fixed;inset:20px;z-index:80';
      ACH_PREVIEW.mountPreviewPane({rootEl,getSessionId:()=>sid}).openArtifact(sid,item);
    },{sid,item:items[0]});
    await require('./preview-parity-context.cjs')(p,items[0],false);
    console.log('PASS',width,'Rust HTML, image regions, retry, per-region privacy and modal/pane context menus');
  }
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/preview-parity-[\w-]+\.cjs:\d+/g));process.exitCode=1});
