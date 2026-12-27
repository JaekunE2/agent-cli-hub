import {hub} from '../config.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {bridge} from './bridge.mjs'
import {profile,releaseProfiles,maintainProfiles} from './profiles.mjs'
import {muse} from './muse.mjs'

const version=JSON.parse(readFileSync(new URL('../app.json',import.meta.url),'utf8')).version
const assets=new Map(['index.html','style.css','ui.js','sessions.js'].map(name=>[
  name==='index.html'?'/':'/'+name,
  [name.endsWith('js')?'text/javascript':name.endsWith('css')?'text/css':'text/html',
    readFileSync(new URL(name,import.meta.url))]
]))
export function app(getDriver=profile,relay=bridge,maintain=maintainProfiles,interval=5000){
  let busy=false,loading,repair
  const server=createServer(async(req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort
    const json=(data,code=200)=>res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',`frame-ancestors 'self' http://localhost:${hub} http://127.0.0.1:${hub}`)
    if(req.headers.host!==host) return json({},403)
    const path=req.url.split('?')[0]
    if(req.method==='GET'&&assets.has(path)){
      const [type,data]=assets.get(path)
      return res.writeHead(200,{'Content-Type':type+';charset=utf-8'}).end(data)
    }
    if(path==='/health') return json({ok:true,id:'muse-dots',instance:server.instance,version})
    const h=req.headers
    if(req.method!=='POST'||h['x-muse-dots']!=='1'||h['content-type']!=='application/json'||
      (h.origin&&h.origin!=='http://'+host)||h['sec-fetch-site']==='cross-site') return json({},403)
    if(path==='/connection'){
      req.resume()
      const id=Number(h['x-muse-account'])
      if(![1,2,3].includes(id))return json({},400)
      try{return json(await (await getDriver(id)).connection?.()||{})}catch{return json({},503)}
    }
    const conflict=()=>json({error:'다른 요청이 처리 중입니다.'},409)
    const waitForRead=loading&&(path==='/context'||path==='/chat')
    if(!server.listening||busy&&path!=='/restore'&&!waitForRead)return conflict()
    let owner=false
    const action=path.slice(1)
    const local=['sessions','read','draft'].includes(action)
    try{
      if(path==='/restart'){
        if(repair)return conflict()
        busy=owner=true
        res.setHeader('Connection','close')
        req.resume()
        if(await releaseProfiles()===false)return json({visible:true},409)
        return json({ok:true})
      }
      let raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        raw+=chunk
        if(raw.length>(action==='chat'?28100000:7100000)) return json({error:'첨부 파일은 합계 20MB까지 가능합니다.'},413)
      }
      let data
      try{data=JSON.parse(raw)}catch{return json({},400)}
      if(waitForRead)await loading?.result
      if(repair)await repair
      if(!server.listening)return conflict()
      if(action==='restore'&&loading&&loading.account===data.account)return json(await loading.result)
      if(busy)return conflict()
      busy=owner=true
      if(action==='restore'){
        const result=Promise.resolve(getDriver(data.account)).then(driver=>muse(driver,action,data))
        loading={account:data.account,result}
        return json(await result)
      }
      if(action==='chat'&&h.accept==='application/x-ndjson'){
        res.writeHead(200,{'Content-Type':h.accept})
        const emit=data=>{if(!res.destroyed)res.write(JSON.stringify(data)+'\n')}
        try{
          const result=await muse(await getDriver(data.account),action,data,{
            onDispatched:()=>emit({sending:true}),onAccepted:()=>emit({accepted:true}),
            onPreview:preview=>emit({preview})
          })
          emit({result})
        }catch{emit({result:{error:'Muse 연결을 확인하세요. 재전송 전에 대화를 확인하세요.'}})}
        return res.end()
      }
      json(local?await relay(action,data):await muse(await getDriver(data.account),action,data))
    }catch(error){
      if(error.contextChanged)return json({contextChanged:true})
      json({error:local?'Hub 세션 상태를 확인하세요.':'Chrome에서 로그인과 대화 상태를 확인하세요. 재시도 전에 전송 여부를 확인하세요.'},502)
    }finally{if(owner){busy=false;loading=null}}
  })
  // Look at local socket events only. Never send keepalive chat messages.
  server.busy=()=>!!(busy||repair)
  const timer=setInterval(()=>{
    if(!server.listening||busy||repair)return
    repair=Promise.resolve().then(maintain).catch(()=>{}).finally(()=>{repair=null})
  },interval)
  timer.unref()
  server.once('close',()=>clearInterval(timer))
  return server
}
