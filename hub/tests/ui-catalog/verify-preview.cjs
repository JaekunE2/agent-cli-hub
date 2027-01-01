'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const input=path.resolve(process.argv[2],'Hub-Sakuga.html')
require('../phase-fixture.cjs')(dir=>{
 const sid=randomUUID(),file=path.join(dir,'한글 폴더',path.basename(input))
 fs.mkdirSync(path.dirname(file))
 fs.copyFileSync(input,file,fs.constants.COPYFILE_EXCL)
 const pinned=[{path:file,addedAt:Date.now()}]
 fs.writeFileSync(path.join(dir,'artifacts-store.json'),JSON.stringify({[sid]:{pinned,hidden:[]}}))
 return {sid,file}
},async({server,data,open,errors})=>{
 const {sid,file}=data
 const q='artifact-file?'+new URLSearchParams({session:sid,path:file})
 for(const tail of ['','&dl=1']){
  const r=await server.api(q+tail)
  assert.equal(r.status,200)
  assert(fs.readFileSync(input).equals(Buffer.from(await r.arrayBuffer())))
 }
 for(const width of [1280,390]){
  const page=await open(width,null,width===390)
  await page.evaluate(({sid,file})=>openArtifact(sid,{
   kind:'html',ext:'html',path:file,name:'Hub-Sakuga.html'
  },undefined,{kind:'recent',id:sid}),data)
  const frame=page.frameLocator('dialog.artifact-preview iframe').first()
  await frame.locator('#results').waitFor({state:'attached',timeout:45000})
  const wrap=frame.locator('#catalog-preview')
  assert.equal(await wrap.locator('img[data-picture]').count(),550)
  assert.equal(await wrap.locator('details').count(),55)
  const first=wrap.locator('details[open] summary')
  assert.equal(await first.innerText(),'위키 · 문서')
  await first.press('Enter')
  const sample=wrap.locator('details').filter({hasText:'위키 · 수식과 차트'})
  await sample.locator('summary').press('Enter')
  for(const choice of ['light','dark','black','neural','matrix']){
   const radio=wrap.locator('input[value='+choice+']')
   if(width===390)await radio.tap()
   else await radio.press('Space')
   assert(await radio.isChecked())
   const pics=sample.locator('figure:visible img')
   assert.equal(await pics.count(),2)
   for(const [i,w] of [1280,390].entries()){
    const pic=pics.nth(i)
    await pic.scrollIntoViewIfNeeded()
    await pic.evaluate(e=>Promise.race([e.decode(),new Promise((_,reject)=>
     setTimeout(()=>reject(Error('Image not decoded')),12000))]))
    assert.equal(await pic.evaluate(e=>e.naturalWidth),w)
   }
   assert.equal(await wrap.evaluate(e=>e.ownerDocument.documentElement.scrollWidth-innerWidth),0)
   console.log('PASS',width,choice)
  }
  await page.close()
  assert.equal(errors.length,1)
  assert.match(errors.shift(),/^Executing inline script violates|^Refused to execute inline script/i)
 }
}).catch(e=>{console.error(e.name,e.message.split('?')[0].slice(0,240));process.exitCode=1})
