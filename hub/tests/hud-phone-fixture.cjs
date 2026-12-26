const assert=require('node:assert/strict')
const fs=require('node:fs')
const dir=require('node:path').resolve(process.argv[2])+'/'
const root='https://hud.test/h/lab/app-signal-hud/relay-session/'
const origin='http://127.0.0.1:4825/'
async function mobile(p){
 const brief=require('../hud-brief')({terms:[{id:'1',exited:null,status:'busy'},{id:'2',exited:null,unreadDone:true},{id:'3',exited:null,needsInput:true,responseKind:'approval'}],attention:[],activeApiChats:[]})
 brief.items.busy[0].percent=46
 brief.items.busy[0].startedAt=brief.at-60000
 const days=require('../hud-days')({local:true,rows:[]},brief.at)
 brief.days={today:{date:days.today.date,total:5,ok:3,issue:1,outputs:2,skipped:1,partial:false},yesterday:{date:days.yesterday.date,total:8,ok:6,issue:2,outputs:3,skipped:0,partial:true}}
 const calls=[],errors=[]
 let fail=false,assetError
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  window.config={wake:'시그널',stop:'잘 가',commandsOnly:true,primary:'local'}
  window.SignalAndroid={phone(){throw Error('screen used')},ready(){},expand(){}}
  localStorage.hudAutoRead='0'
  localStorage.hudAllowTalk='1'
 })
 await p.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url())
  if(u.origin!=='https://hud.test')return r.abort()
  const end=u.pathname.split('/').pop()
  const json=json=>r.fulfill({json})
  if(end==='channel'){
   const {op}=req.postDataJSON()
   calls.push(op)
   if(op==='watch'){
    await new Promise(done=>setTimeout(done,450))
    if(p.isClosed())return
    return json({unchanged:true})
   }
   return json({state:'idle',rev:'r1',choices:[],links:[],models:[{id:'one',type:'server',name:'기본'}],model:'one',messages:[],options:{}})
  }
  if(end==='hub-brief'){
   assert.equal(u.pathname,'/h/lab/app-hud-studio/relay-session/hub-brief')
   assert.equal(req.postData(),null)
   calls.push('brief')
   if(fail){fail=false;return r.fulfill({status:503,json:{}})}
   return json(brief)
  }
  if(end==='_hud_status'){
   const id=req.headers()['x-hud-chat']
   if(id){
    calls.push('npu')
    await p.evaluate(id=>window.hudChatReply(id,'1'),id)
   }
   return json({chat:true,enabled:false,device:'휴대폰 NPU',model:'준비 완료'})
  }
  if(end==='models')return json({models:[{ready:true,id:'local',engine:'sense'}]})
  if(end==='recognize')return json({text:'허브 업무 정리해 줘'})
  if(end==='direct')return json({models:[]})
  if(end==='health')return json({app:'signal-hud'})
  if(['ambient.mjs','panel.css','hud-speech.mjs'].includes(end)){
   const body=fs.readFileSync(dir+'assets/'+end,'utf8')+(end==='ambient.mjs'?'\nwindow.labVoice=phrase;':'')
   return r.fulfill({contentType:end.endsWith('.css')?'text/css':'text/javascript',body})
  }
  if(!end||/^[a-z0-9-]+\.(mjs|css)$/.test(end)){
   try{
    const res=await fetch(origin+end,{redirect:'error',signal:AbortSignal.timeout(4500)})
    if(!res.ok)throw Error('HTTP '+res.status)
    let body=await res.text()
    if(!end)body=body.replace(/pilot\.mjs[^"]+/,'ambient.mjs').replace(/pilot\.css[^"]+/,'panel.css')
    return r.fulfill({contentType:res.headers.get('content-type'),body})
   }catch(e){
    const reason=e.cause?.code||e.code||e.message
    assetError??=Error('HUD '+p.viewportSize().width+'px '+(end||'index')+' · '+reason)
    errors.push(assetError.message)
    return r.abort()
   }
  }
  return json({})
 })
 await p.goto(root).catch(e=>{throw assetError||e})
 if(assetError)throw assetError
 return {brief,calls,errors,failNext:()=>{fail=true}}
}
module.exports={mobile,dir}
