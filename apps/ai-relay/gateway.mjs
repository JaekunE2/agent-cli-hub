import https from 'node:https'
import net from 'node:net'
import {once} from 'node:events'
import {identity,verify} from './identity.mjs'
import {handler} from './http.mjs'
import {dispatch} from './assistants.mjs'

async function bind(server,c){
  server.listen({host:c.address,port:c.port,exclusive:true})
  await once(server,'listening')
}
export async function probe(c){
  const s=net.createServer(socket=>socket.end())
  await bind(s,c)
  s.close()
}

export async function gateway(root,c,secret,call){
  const tls=await identity(root,c.address)
  let active=true,busy=false,trials=[],revision=0
  const server=https.createServer(tls,handler(true,async input=>{
    const now=Date.now()
    trials=trials.filter(t=>now-t<60000)
    if(!active||trials.length>=12)throw Error('잠시 후 다시 접속하세요.')
    trials.push(now)
    const current=revision
    if(!await verify(input.password,secret)||!active||current!==revision)throw Error('접속 암호를 확인하세요.')
    trials.splice(trials.indexOf(now),1)
    if(input.action==='connect')return {names:['muse','dots'].filter(n=>c[n])}
    if(busy)throw Error('다른 요청이 처리 중입니다.')
    busy=true
    try{return await dispatch(c,input,call)}finally{busy=false}
  }))
  server.requestTimeout=30000
  await bind(server,c)
  return {fingerprint:tls.fingerprint,config:c,
    update(next,key){revision++;Object.assign(c,next);secret=key;server.closeAllConnections()},
    close(){active=false;server.close();server.closeAllConnections()}}
}
