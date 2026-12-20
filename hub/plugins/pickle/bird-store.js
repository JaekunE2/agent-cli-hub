'use strict'
const fs=require('node:fs')

module.exports=function birdStore(box){
  const path=box.path+'.pending'
  let timer
  function save(item){
    if(item){
      fs.writeFileSync(path+'.tmp',JSON.stringify(item),{mode:0o600})
      fs.renameSync(path+'.tmp',path)
    }else fs.rmSync(path,{force:true})
    clearTimeout(timer)
    box.item=item
    if(item)timer=setTimeout(()=>{
      try{save()}catch{delete box.item}
    },Math.max(1,item.until-Date.now())).unref()
  }
  fs.rmSync(path+'.tmp',{force:true})
  if(fs.existsSync(path)){
    const item=JSON.parse(fs.readFileSync(path,'utf8'))
    save(box.key&&item.until>Date.now()?item:undefined)
  }
  box.save=save
}
