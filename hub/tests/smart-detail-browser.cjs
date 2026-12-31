'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,1366]){
   const p=await b.newPage({viewport:{width,height:780}});
   p.setDefaultTimeout(10000);
   let release;
   const pending=new Promise(r=>{release=r});
   await p.route('**/api/session/edit-overlaps?*',async r=>{await pending;await r.fulfill({json:{overlaps:[]}})});
   await p.route('**/api/session/impact?*',r=>r.fulfill({json:{git:false}}));
   await p.route('**/api/smart/health?*',r=>r.fulfill({json:{running:'1.0.7'}}));
   await p.goto(app.url);await p.waitForFunction(()=>booted);
   await p.evaluate(()=>smartActions({startedAt:1,history:[]},{
    request:Array.from({length:22},(_,i)=>'x'.repeat(210)+i).join('\n'),answers:[],cwd:'D:/demo',
    files:Array.from({length:55},(_,i)=>({path:'src/long/feature/path/to/file/'+i+'.js',hasDiff:true})),
    calls:[{cooperation:true,startedAt:5,status:'error',agent:'agy',error:'Timeout <script>'}]
   },'files'));
   assert.equal(await p.locator('[data-report="extra"]').evaluate(el=>el.open),false);
   await p.locator('[data-report="extra"] > summary').click();
   await p.locator('[data-health]').getByText(/1.0.7/).waitFor();
   release();
   const lines=p.locator('[data-scope] div');
   assert.equal(await lines.count(),22);
   assert.match(await lines.last().textContent(),/x{210}21$/);
   assert.equal(await p.locator('[data-diff]').count(),55);
   await p.locator('[data-reviews]').getByText(/Timeout/).waitFor();
   assert.equal(await p.locator('[data-reviews] button').count(),1);
   assert.equal(await p.locator('[data-reviews] script').count(),0);
   const tools=p.locator('.drw-foot [data-tools]');
   await p.locator('.drw-foot summary').click();
   const pos=await tools.boundingBox();
   assert.ok(pos.y+pos.height<=781);
   await p.locator('.drw-body').evaluate(el=>el.scrollTop=el.scrollHeight);
   assert.equal((await tools.boundingBox()).y,pos.y);
   console.log('PASS SMART detail',width);
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
