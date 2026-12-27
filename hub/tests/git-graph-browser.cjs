const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
 for(const width of [320,1280]){
  const p=await b.newPage({viewport:{width,height:840}});
  const errors=[],calls=[],root='D:/demo';
  const commits=[['a','bc'],['b','d'],['c','d'],['d','']].map(([hash,parents])=>({
   hash,parents:[...parents],short:hash,body:'details <demo>',subject:'Merge <demo> '+hash,author:'Test',ts:1735000000000,refs:hash==='a'?['HEAD -> main']:[]
  }));
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.route('**/api/git/review?*',req=>{
   const view=new URL(req.request().url()).searchParams.get('view');
   calls.push(view);
   return req.fulfill({json:{ok:true,root,branch:'main',branchHistory:true,lazyTabs:view,commits:commits.slice(0,1),unstaged:[{path:'src/lib/index.js',status:'M'}]}});
  });
  await p.route('**/api/git/history?*',req=>{
   assert.equal(new URL(req.request().url()).searchParams.get('scope'),'local');
   const ref=new URL(req.request().url()).searchParams.get('ref');
   calls.push(ref);
   const branches=[['main','a'],['feature','b'],['origin/side','c'],['older','e'],['alias','e'],['hub-task/demo','d'],['hub-task/abcd1234','b']].map(([name,hash])=>{
     const remote=name.startsWith('origin/');
     return {id:'refs/'+(remote?'remotes/':'heads/')+name,name,hash,remote,attached:name==='hub-task/abcd1234',subject:'Commit <sample>'};
   });
   const older=[{...commits[2],hash:'e',short:'e'},commits[3]];
   return req.fulfill({json:{ok:true,root,branches,commits:ref==='refs/heads/older'?older:commits}});
  });
  await p.goto(f.url);
  await p.waitForFunction(()=>booted);
  await p.evaluate(cwd=>mountGitReviewPanel(document.querySelector('#view'),{cwd,compact:true}),root);
  await p.fill('[data-gr-commit-msg]','draft');
  assert.deepEqual(calls,['changes']);
  await p.click('[data-gr-tab=graph]');
  await p.waitForSelector('[data-gr-hash]');
  assert.equal(await p.locator('.pg-log-row').count(),4);
  assert.equal(await p.locator('.pg-log-row:first-child svg path').count(),2);
  assert.match(await p.locator('.pg-log-row').first().innerText(),/Merge <demo> a/);
  await p.locator('.pg-log-info').first().click();
  assert.match(await p.locator('.pg-log-detail:visible').innerText(),/details <demo>/);
  assert.equal(await p.locator('[data-gr-graph]').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
  await p.click('[data-gr-tab=changes]');
  assert.equal(await p.inputValue('[data-gr-commit-msg]'),'draft');
  await p.click('[data-gr-tab=graph]');
  const hashes=()=>p.locator('[data-gr-hash]').evaluateAll(rows=>rows.map(el=>el.dataset.grHash));
  assert.deepEqual(calls,['changes','']);
  assert.equal(await p.locator('[data-ref-jump]').count(),6);
  assert.equal(await p.locator('[data-ref-jump][aria-current]').getAttribute('data-ref-jump'),'refs/heads/main');
  assert.equal(await p.locator('[data-ref-current],[data-ref-reset],[data-ref-remove]').count(),0);
  const generated=p.locator('.pg-ref-tasks [data-ref-jump]');
  assert.equal(await generated.isVisible(),false);
  await p.locator('.pg-ref-tasks summary').click();
  assert.match(await generated.innerText(),/작업 폴더 연결됨/);
  assert.match(await generated.innerText(),/Commit <sample>/);
  await generated.click();
  assert.match(await p.locator('.pg-log-detail').innerText(),/Merge <demo> b/);
  assert.deepEqual(calls,['changes','']);
  await p.click('[data-ref-jump="refs/heads/hub-task/demo"]');
  assert.match(await p.locator('.pg-log-detail').innerText(),/Merge <demo> d/);
  await p.click('[data-ref-group=remote]');
  await p.fill('[data-ref-search]','SIDE');
  assert.equal(await p.locator('[data-history-ref]:visible').count(),1);
  await p.check('[data-history-ref][value="refs/remotes/origin/side"]');
  await p.click('[data-ref-apply]');
  await p.waitForSelector('[data-ref-remove]');
  assert.deepEqual(await hashes(),['a','b','c','d']);
  assert.equal(await p.locator('.pg-label[data-kind=remote]').count(),1);
  assert.equal(await p.locator('[data-gr-graph]').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
  await p.click('[data-gr-tab=changes]');
  await p.click('[data-gr-tab=graph]');
  await p.click('[data-ref-remove]');
  assert.equal(await p.locator('.pg-label[data-kind=remote]').count(),0);
  await p.click('[data-ref-jump="refs/heads/older"]');
  await p.waitForSelector('[data-gr-hash=e]');
  assert.deepEqual((await hashes()).sort(),['a','b','c','d','e']);
  await p.click('[data-ref-jump="refs/heads/alias"]');
  assert.deepEqual(calls,['changes','','refs/heads/older']);
  assert.deepEqual(errors,[]);
  console.log('PASS Git graph',width);
 }
 }finally{await b.close();await f.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
