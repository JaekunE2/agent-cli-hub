import {setTimeout as delay} from 'node:timers/promises'

const states=new WeakMap()

// Login and transcript reads can succeed even while the chat gateway is down.
// Observe the app's own socket without storing URLs, frames or credentials.
export function monitor(page){
  if(states.has(page))return
  const state={socket:null,online:false,issue:''}
  states.set(page,state)
  page.on('request',request=>{
    if(request.isNavigationRequest()&&request.frame()===page.mainFrame())
      Object.assign(state,{socket:null,online:false,issue:''})
  })
  page.on('websocket',socket=>{
    const url=new URL(socket.url())
    if(url.protocol!=='wss:'||url.hostname!=='hatch.metaaivm.com')return
    state.socket=socket
    state.online=false
    const ready=()=>{
      if(socket!==state.socket)return
      state.issue=''
      state.online=true
    }
    socket.once('framereceived',ready)
    socket.once('socketerror',message=>{
      if(socket!==state.socket)return
      const code=String(message).match(/response code: (\d{3})/)?.[1]
      state.online=false
      state.issue=code?'HTTP '+code:'연결 오류'
    })
    socket.once('close',()=>{
      if(socket!==state.socket)return
      state.online=false
      state.issue||='연결 끊김'
    })
  })
}

export async function connection(page,wait=0){
  const state=states.get(page)
  if(!state)return {}
  const until=Date.now()+wait
  while(!state.online&&!state.issue&&Date.now()<until)await delay(100)
  if(state.online)return {connected:true}
  const reason=state.issue||'연결 대기 중'
  return {connected:false,reason,notice:'Muse 실시간 연결 불가 · '+reason+' · 대화 기록만 볼 수 있습니다.'}
}
