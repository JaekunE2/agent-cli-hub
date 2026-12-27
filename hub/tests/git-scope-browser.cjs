const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
 for (const width of [320,1280]) {
 const p=await b.newPage({viewport:{width,height:840}});
 p.setDefaultTimeout(12000);
 const errors=[]; p.on('pageerror',e=>errors.push(e.message));
 const root='D:/Workspace/Projects/checkout-web';
 const repos=[{root,files:['src/cart.ts','src/checkout.ts']},{root:'D:/Workspace/server',files:['app.js']}];
 let calls=0;
 await p.route('**/api/git/**',route=>{
 const url=new URL(route.request().url());
 if(url.pathname==='/api/git/target')return route.fulfill({json:{cwd:root,revision:1,pinned:true,repos}});
 calls++;
 return route.fulfill({json:{ok:true,root,lazyTabs:true,branch:'feature/cart',pushTarget:'origin/feature/cart',origin:{lab:true,base:'https://gitlab.com/demo/app'},commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}],staged:[{path:'other.js',status:'A'}],unstaged:['src/cart.ts','src/checkout.ts',...Array.from({length:100},(_,i)=>'src/extra-'+i+'.ts')].map(path=>({path,status:'M'})),untracked:[{status:'?',path:'README.md'}]}});
 });
 await p.goto(f.url);
 await p.waitForFunction(()=>booted&&state.terms.length);
 await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
 await p.click('#bar [data-session-git-open]');
 await p.waitForSelector('[data-gr-commit-msg]');
 assert.equal(await p.locator('[data-gr-file]').count(),82);
 assert.equal(await p.locator('[data-gr-lt-filter]').count(),0);
 await p.click('[data-gr-tree]');
 assert.equal(await p.locator('[data-dir="src/"] summary').innerText(),'src');
 await p.click('[data-more-files]');
 assert.equal(await p.locator('[data-gr-file]').count(),104);
 assert.equal(await p.locator('[data-dir="src/"]').count(),1);
 await p.click('[data-dir="src/"] summary');
 assert.equal(await p.locator('[data-gr-file]:visible').count(),2);
 await p.click('[data-gr-tree]');
 assert.equal(await p.locator('[data-gr-file]:visible').count(),104);
 assert.equal(await p.locator('[data-gr-stage-all]').count(),1);
 assert.equal(calls,1);
 assert.deepEqual(errors,[]);
 assert.equal(await p.locator('[data-git-panel]').evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
 console.log('PASS file tree, paging and list',width);
 await p.close();
 }
 }finally{await b.close();await f.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
