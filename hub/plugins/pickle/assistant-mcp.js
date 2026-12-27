'use strict'
const {randomBytes,randomUUID}=require('node:crypto')
const fs=require('node:fs')
const {join}=require('node:path')
const protocol=require('./assistant-tools')

module.exports=function createBoxes(dir){
  const boxes=new Map()
  for(const name of ['grok','bird']){
    const path=join(dir,'assistant-'+name+'.key')
    const key=fs.existsSync(path)?fs.readFileSync(path,'utf8'):''
    boxes.set(name,{path,key,seen:0})
  }
  require('./bird-store')(boxes.get('bird'))
  function admin({name,op,text,id,direct},base){
    const b=boxes.get(name)
    if(!b)throw Error('비서 이름을 확인하세요.')
    if(b.item?.until<=Date.now())b.save?b.save():delete b.item
    const bird=name==='bird'
    if(op==='link'){
      const url=new URL(base)
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('피클 HTTPS 주소 설정을 확인하세요.')
      if(!b.key){
        const key=randomBytes(32).toString('hex')
        fs.writeFileSync(b.path,key,{flag:'wx',mode:0o600})
        b.key=key
      }
      const root=base+'/assistant/'+name+'/'+b.key
      return {address:root+'/mcp',...(name==='bird'?{webAddress:root+'/inbox'}:{})}
    }
    if(op==='unlink'){
      b.save?.()
      fs.rmSync(b.path,{force:true})
      const fresh={path:b.path,key:'',seen:0}
      if(bird)require('./bird-store')(fresh)
      boxes.set(name,fresh)
      return {ok:true}
    }
    const ready=!!b.key&&Date.now()-b.seen<600000
    if(op==='state')return {ready,enabled:!!b.key,read:!!b.item?.read,
      ...(bird?{publicAddress:base+'/assistant/bird/status',turn:b.item}:{})}
    if(op==='queue'){
      if(name==='bird'&&!b.key)throw Error('버드 탭에서 전용 주소를 발급하세요.')
      if(name!=='bird'&&!ready)throw Error('비서에서 next_request를 호출한 후 연결하세요.')
      if(b.item&&!(bird&&b.item.reply&&b.item.direct))throw Error('이전 답변을 기다리고 있습니다.')
      if(typeof text!=='string'||!text.trim()||text.length>6000)throw Error('메시지를 확인하세요.')
      const item={id:randomUUID(),text,until:Date.now()+(bird?86400000:310000)}
      if(bird)b.save({...item,direct:!!direct})
      else b.item=item
      return {id:item.id,until:item.until}
    }
    if(!b.item||id!==b.item.id)throw Error('연결이 해제되었거나 요청이 만료되었습니다.')
    if(op==='result')return {reply:b.item.reply}
    if(op==='cancel'){if(bird)b.save();else delete b.item;return {ok:true}}
    throw Error('요청을 확인하세요.')
  }
  function match(parts,same){
    const [,name,key,end]=parts,b=boxes.get(name)
    if(end!=='mcp'&&!(name==='bird'&&end==='inbox'))return
    if(!b||parts.length!==4||!/^\w{64}$/.test(b.key)||!same(key,b.key))return
    const call=msg=>boxes.get(name)===b?protocol(b,msg):null
    if(name==='bird')call.web=()=>{
      const item=b.item
      if(boxes.get(name)!==b||!item||item.reply||item.until<=Date.now())return
      item.read=true
      return item
    }
    return call
  }
  return {admin,match,pending(){
    const item=boxes.get('bird').item
    return !!item&&!item.reply&&item.until>Date.now()
  }}
}
