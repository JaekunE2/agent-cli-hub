import {setTimeout as delay} from 'node:timers/promises'

const states=new WeakMap()

// Login and transcript reads can succeed even while the chat gateway is down.
// Observe the app's own socket without storing URLs, frames or credentials.
export function monitor(page){
  if(states.has(page))return
  const state={socket:null,online:false,issue:'',openingAt:Date.now()}
  const failed=reason=>{
    state.online=false
    state.issue=reason
    state.lastDrop={at:Date.now(),reason}
  }
  states.set(page,state)
  page.on('request',request=>{
    if(request.isNavigationRequest()&&request.frame()===page.mainFrame())
      Object.assign(state,{socket:null,online:false,issue:'',openingAt:Date.now()})
  })
  page.on('websocket',socket=>{
    const url=new URL(socket.url())
    if(url.protocol!=='wss:'||url.hostname!=='hatch.metaaivm.com')return
    state.socket=socket
    state.openingAt=Date.now()
    state.online=false
    state.issue=''
    const ready=()=>{
      if(socket!==state.socket)return
      state.issue=''
      state.online=true
      if(state.lastDrop&&!state.lastDrop.restoredAt)state.lastDrop.restoredAt=Date.now()
    }
    socket.once('framereceived',ready)
    socket.once('socketerror',message=>{
      if(socket!==state.socket)return
      const code=String(message).match(/response code: (\d{3})/)?.[1]
      failed(code?'HTTP '+code:'연결 오류')
    })
    socket.once('close',()=>{
      if(socket!==state.socket)return
      if(!state.issue)failed('연결 끊김')
    })
  })
}

export async function connection(page,wait=0){
  const state=states.get(page)
  if(!state)return {}
  const until=Date.now()+wait
  while(!state.online&&!state.issue&&Date.now()<until)await delay(100)
  const recent=state.lastDrop?{lastDrop:{...state.lastDrop}}:{}
  if(state.online)return {connected:true,...recent}
  if(!state.issue&&Date.now()-state.openingAt<15000)
    return {connected:false,opening:true,...recent,reason:'연결 대기 중',notice:'Muse 실시간 연결을 기다리고 있습니다.'}
  const reason=state.issue||'연결 대기 중'
  return {connected:false,...recent,reason,notice:'Muse 실시간 연결 불가 · '+reason+' · 대화 기록만 볼 수 있습니다.'}
}
