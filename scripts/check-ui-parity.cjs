'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
const fixture=require('../hub/tests/browser-fixture');
const base=path.resolve(process.argv[2],'payload/hub/public');

const native=require(path.resolve(base,'../../runtime/hub-native.node'));
async function run(browser,url,packed){
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 if(packed)await page.route('**/*',r=>{
   const name=new URL(r.request().url()).pathname;
   const file=path.join(base,name==='/'?'index.html':name);
   const script=native.uiScript(name.slice(1));
   if(script)return r.fulfill({body:script,contentType:'application/javascript'});
   return file.startsWith(base+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()
     ?r.fulfill({path:file}):r.continue();
 });
 await page.goto(url+'/?open=appearance');
 await page.waitForSelector('#hubTheme',{timeout:15000});
 await page.evaluate(()=>document.fonts.ready);
 const result=[];
 for(const mode of ['system','light','dark','black','sakuga','matrix','neural']){
   await page.evaluate(mode=>{
     applyTheme(mode==='sakuga'?'dark':mode);
     applyStyle(mode==='sakuga'?'sakuga':'default');
   },mode);
   for(const width of [1280,390]){
     await page.setViewportSize({width,height:800});
     await page.waitForTimeout(350);
     result.push(await page.evaluate(()=>{
       const root=document.documentElement;
       const info=selector=>{
         const el=document.querySelector(selector),s=getComputedStyle(el);
         const {width,height}=el.getBoundingClientRect();
         return [Math.round(width),Math.round(height),s.color,s.backgroundColor,s.fontFamily,s.display];
       };
       return [root.dataset.theme,root.dataset.style,root.scrollWidth<=innerWidth+1,
        ...['#sidebar','#view','#hubTheme','#hubStyle'].map(info)];
     }));
   }
 }
 assert.deepEqual(errors,[]);
 await page.close();
 return result;
}
(async()=>{
 const app=await fixture({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
   const source=await run(b,app.url,false);
   const packaged=await run(b,app.url,true);
   assert.deepEqual(packaged,source);
   assert(packaged.every(r=>r[2]));
   console.log('Matching theme, geometry, color and font checks:',packaged.length);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
