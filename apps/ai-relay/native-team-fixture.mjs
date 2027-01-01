import {createServer,request,Agent} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createHmac,randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

export const nonce=()=>randomBytes(32).toString('hex')
export const common={'content-type':'application/json','x-ai-relay':'1','x-ai-workflow':'1'}
export const text=' { "action":"integrated", "value":"한글 🌿" }\n'
export async function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'ai-relay-')),key=nonce(),hub=18450
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const previous={HUB_DIR:process.env.HUB_DIR,CCD_PORT:process.env.CCD_PORT}
  t.after(()=>{for(const [k,v] of Object.entries(previous)){
    if(v===undefined)delete process.env[k]
    else process.env[k]=v
  }})
  process.env.HUB_DIR=dir
  process.env.CCD_PORT=String(hub)
  writeFileSync(join(dir,'.token'),key+'\n',{flag:'wx'})
  const {handler}=await import('./http.mjs')
  const calls=[],api=input=>{calls.push(input.action);return {ok:true}}
  const local=handler(false,api),remote=handler(true,api)
  let mode='local'
  const server=createServer((req,res)=>{
    if(mode==='remote')return remote(req,res)
    return local(req,res,mode==='proxy'?{path:req.url,headers:{...req.headers,host:'127.0.0.1:4792'}}:undefined)
  })
  server.keepAliveTimeout=10000
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const port=server.address().port
  const client=()=>new Agent({keepAlive:true,maxSockets:1})
  const one=client(),other=client()
  t.after(()=>{one.destroy();other.destroy();server.close()})
  async function send(headers={},body,agent=one,path){
    const post=body!==undefined
    const req=request({host:'127.0.0.1',port,method:post?'POST':'GET',agent,
      path:path??(post?'/api':'/health'),headers:post?{'content-length':Buffer.byteLength(body),...headers}:headers})
    const response=once(req,'response')
    req.end(body)
    const [res]=await response
    let data=''
    for await(const chunk of res)data+=chunk
    assert(!data.includes(key)&&!JSON.stringify(res.headers).includes(key))
    return {status:res.statusCode,reused:req.reusedSocket,proof:res.headers['x-ai-proof'],ticket:res.headers['x-ai-ticket'],data:JSON.parse(data)}
  }
  const mac=s=>createHmac('sha256',key).update(s).digest('hex')
  async function start(body=text,n=nonce(),agent){
    const h={'x-ai-challenge':n}
    const r=await send(h,undefined,agent)
    assert.equal(r.status,200)
    assert.equal(r.data.hub,hub)
    assert(/^[a-f0-9]{64}$/.test(r.ticket))
    const binding=hub+'\n'+n+'\n'+r.ticket
    assert(r.proof===mac('relay-service-v1\n'+binding))
    return {...common,...h,'x-ai-proof':mac('relay-action-v1\n'+binding+'\n'+body)}
  }
  return {calls,send,start,other,key,mac,port,mode:value=>{mode=value}}
}
