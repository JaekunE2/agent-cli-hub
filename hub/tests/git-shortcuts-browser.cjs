'use strict'
const {chromium}=require('playwright'), assert=require('node:assert/strict')
;(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
  for(const [width,lab] of [[320,true],[390,false],[1280,true]]){
   const p=await b.newPage({viewport:{width,height:850}})
   p.setDefaultTimeout(4500)
   const writes=[],errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   const base=lab?'https://gitlab.com/demo/sub/app':'https://github.com/demo/app'
   const branch='feature/채팅&ui',hash='a'.repeat(40)
   await p.route('**/api/git/**',r=>{
    if(r.request().method()!=='GET')writes.push(r.request().url())
    return r.fulfill({json:{ok:true,branch,root:'demo',origin:{lab,base},commits:[{hash,short:hash.slice(0,7)}],
      state:'passed',pull:{url:base+(lab?'/-/merge_requests/5':'/pull/5'),number:5,commit:hash,review:'conflict'}}})
   })
   await p.goto(f.url)
   await p.waitForFunction(()=>booted)
   await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true))
   await p.evaluate(q=>{
    window.copyText=v=>window.copied=v
    openCommandPalette(q)
   },lab?'gitlab':'git')
   await p.press('#cmdkIn','Enter')
   await p.click('[data-git-panel] .pg-more summary')
   await p.waitForSelector('[data-git-panel] nav')
   const links=p.locator('nav[aria-label="origin 바로가기"] a')
   assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(n=>n.href)),
     (lab?['','/-/issues','/-/merge_requests','/-/pipelines']:['','/issues','/pulls','/actions']).map(s=>base+s))
   assert.equal(await p.locator('[data-gr-pr-create]').count(),lab?0:1)
   if(lab){
    const url=new URL(await p.locator('.pg-push a').getAttribute('href'))
    assert.equal(url.searchParams.get('merge_request[source_branch]'),branch)
   }
   for(const [name,value] of [['branch',branch],['commit',hash]]){
    await p.click('[data-gr-copy='+name+']')
    assert.equal(await p.evaluate(()=>window.copied),value)
   }
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
   await p.click('[data-gr-ci]')
   await p.getByText(/병합 충돌/).first().waitFor()
   assert.deepEqual(writes,[])
   assert.deepEqual(errors,[])
   console.log('PASS Git shortcuts, CI review, no writes',width)
  }
 }finally{await b.close();await f.close()}
})()
