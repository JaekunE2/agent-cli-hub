'use strict'
const {chromium}=require('playwright')

// Keep the original PNG captures on disk. Use a smaller, same-size copy in the
// offline viewer so the five themes fit the Hub's 32 MiB review snapshot.
module.exports=async screens=>{
 const browser=await chromium.launch({args:['--disable-gpu']})
 try{
  const p=await browser.newPage({serviceWorkers:'block'})
  await p.route('**/*',r=>r.abort())
  for(const s of screens){
   const slim=await p.evaluate(async pic=>{
    const img=new Image()
    img.src='data:image/png;base64,'+pic
    await img.decode()
    const c=document.createElement('canvas')
    c.width=img.width
    c.height=img.height
    c.getContext('2d').drawImage(img,0,0)
    const url=c.toDataURL('image/webp',.92)
    return url.startsWith('data:image/webp;')&&url.length<pic.length*.9?url.split(',')[1]:null
   },s.pic)
   if(slim){s.pic=slim;s.mime='image/webp'}
  }
 }finally{await browser.close()}
}
