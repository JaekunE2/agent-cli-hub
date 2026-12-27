'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

module.exports=async run=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  const root='D:\\Work\\demo';
  const files={'main.js':'const start=1;\nanswer(3);\nlast();','lib.js':'const answerExtra=0;\nexport function answer(x){ return x; }\n// answer(x)',
    '경로 폴더/foo.py':'# abc\nprint(1)\nraise Exception()'};
  try{
    for(const width of [320,390,1280]){
      const p=await b.newPage({viewport:{width,height:760},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      const errors=[],calls=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/code/**',r=>{
        const url=new URL(r.request().url()), q=url.searchParams;
        const path=q.get('path'),api=url.pathname.split('/').pop();
        calls.push({api,path,q:q.get('q'),method:r.request().method(),root:q.get('cwd')});
        const matches=Object.entries(files).flatMap(([file,body])=>body.split('\n').map((text,i)=>({file,text,line:i+1}))).filter(m=>m.text.includes(q.get('q')));
        const response={file:{root,path,abs:root+'\\'+path?.replaceAll('/','\\'),content:files[path]},tree:{root,items:[]},search:{root,matches}};
        return r.fulfill({json:{ok:true,...response[api]}});
      });
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      const cwd=width===390?'d:/work/demo/':root;
      await p.evaluate(cwd=>HUB_CODE.open({cwd,file:'main.js'}),cwd);
      const ta=p.locator('[data-cw-ta]:enabled');
      await ta.waitFor();
      const fits=()=>p.evaluate(()=>['.cw-shell','.cw-main','.cw-commands'].every(q=>{
        const el=document.querySelector(q);return el.scrollWidth<=el.clientWidth+1;
      }));
      await run({p,ta,width,root,calls,files,fits});
      assert.deepEqual(errors,[]);
      assert.ok(calls.every(x=>x.method==='GET'&&(x.root===root||x.root===cwd)));
      console.log('PASS code navigation',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
};
