'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const esbuild=require('esbuild');
const productFiles=require('../../scripts/product-files');

async function check(source,loader,sourcefile){
  const {warnings}=await esbuild.transform(source,{loader,sourcefile,logLevel:'silent'});
  assert.deepEqual(warnings.map(w=>[w.location?.line,w.text]),[],sourcefile);
}

(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  let html=0, styles=0, inline=0;
  try{
    const p=await b.newPage({serviceWorkers:'block'});
    await p.route('**/*',r=>r.abort());
    for(const file of productFiles('html','css')){
      const source=fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
      if(file.endsWith('.css')){
        await check(source,'css',file);
        styles++;
        continue;
      }
      // Parse inert documents. Never navigate to the app or run the embedded scripts.
      const blocks=await p.evaluate(text=>{
        const doc=new DOMParser().parseFromString(text,'text/html');
        return [...doc.querySelectorAll('style, script:not([src])')].filter(n=>
          !n.type || /^(module|text\/css|(text|application)\/(java|ecma)script)$/i.test(n.type)
        ).map(n=>[n.localName==='style'?'css':'js',n.textContent]);
      },file==='hub/tests/ui-catalog/index.html'?source.replace('/*payload*/','{}'):source);
      html++;
      for(const [i,[kind,code]] of blocks.entries()){
        if(!code.trim())continue;
        await check(code,kind,file+'#'+(i+1));
        inline++;
      }
    }
    assert.ok(html && styles && inline);
    console.log('PASS web sources',{html,styles,inline});
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
