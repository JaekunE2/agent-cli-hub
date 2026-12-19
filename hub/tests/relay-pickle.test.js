const {chromium}=require('playwright')
const test=require('node:test')
const assert=require('node:assert/strict')

test('Pickle blocks early send and delivers file references with long Markdown',async t=>{
  const uploads=[],posts=[]
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    const send=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true}
    if(url.pathname==='/api/plugins/pickle/upload'){
      const parts=[]
      req.on('data',b=>parts.push(b))
      req.on('end',()=>{
        const data=Buffer.concat(parts),name=url.searchParams.get('name')
        uploads.push({data,name})
        setTimeout(()=>send({id:'F'+uploads.length,size:data.length,name}),100)
      })
      return true
    }
    if(url.pathname==='/api/plugins/pickle/add'){
      let s=''
      req.setEncoding('utf8')
      req.on('data',c=>s+=c)
      req.on('end',()=>{posts.push(JSON.parse(s));send({item:{id:'P1'}})})
      return true
    }
    if(url.pathname==='/api/plugins/pickle')return send({items:[]})
  })
  t.after(()=>app.close())
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const p=await browser.newPage()
  p.setDefaultTimeout(4500)
  await p.goto(app.url)
  await p.addScriptTag({path:require.resolve('../plugins/pickle/ui.js')})
  await p.evaluate(async()=>{
    const frame=document.createElement('iframe')
    document.body.append(frame)
    const doc=frame.contentDocument
    doc.body.innerHTML='<textarea></textarea><button>send</button>'
    const box=doc.querySelector('textarea'),btn=doc.querySelector('button')
    box.value='한글\n'.repeat(2000)
    pickleChat.attach(box,null)
    const dt=new DataTransfer()
    for(const i of [1,2])dt.items.add(new File([new Uint8Array([255,0,i])],i+'.png'))
    box.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    await pickleChat.send(box,btn,'')
    window.finishUpload=()=>!box.dataset.pkUploading&&pickleChat.send(box,btn,'')
  })
  await p.waitForFunction(()=>window.finishUpload())
  assert.equal(posts.length,1)
  assert.match(posts[0].text,/@F3 .*@F1 @F2/)
  assert.match(uploads[2].name,/\.md$/)
  assert.equal(uploads[2].data.toString(),'한글\n'.repeat(2000)+'@F1 @F2 ')
  assert.deepEqual(uploads[1].data,Buffer.from([255,0,2]))
})
