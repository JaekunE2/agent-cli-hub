import {directAgent} from './integrated-plan.mjs'

async function dispatch(name,op,text,stopped){
  if(name==='duet')return (await import('./direct-duet.mjs')).duet(op,text,stopped)
  return (await import('./integrated-agents.mjs')).inbox(name,op,text,stopped)
}

export function channels(driver=dispatch){
  const rooms=new Map()
  function room(name){
    if(!directAgent(name))throw Error('비서를 확인하세요.')
    if(!rooms.has(name))rooms.set(name,{ready:false,busy:false,messages:[],error:''})
    return rooms.get(name)
  }
  async function act(name,op,text,stopped=()=>false){
    const r=room(name)
    if(r.busy)throw Error('이미 처리 중인 대화입니다.')
    if(op==='send'&&name!=='bird'&&!r.ready)throw Error('해당 비서 탭에서 먼저 연결하세요.')
    if(op==='send'&&(typeof text!=='string'||!text.trim()||text.length>6000))throw Error('메시지는 1~6000자로 입력하세요.')
    r.busy=true
    r.error=''
    const turn={text}
    if(op==='send')r.messages=[...r.messages.slice(-39),turn]
    try{
      const reply=await driver(name,op,text?.trim(),stopped)
      if(op==='send'){
        if(!reply?.trim())throw Error('응답을 확인하지 못했습니다.')
        turn.reply=reply
      }
      r.ready=true
      return reply
    }catch(e){
      r.ready=false
      r.error=/^[가-힣]/.test(e.message)?e.message:'웹 또는 MCP 연결을 확인하세요. 재전송 전에 수신 여부를 확인하세요.'
      if(op==='send')turn.error=r.error
      throw Error(r.error)
    }finally{r.busy=false}
  }
  function api({name,op,text}={}){
    const r=room(name)
    if(driver===dispatch&&name==='bird'&&['state','send','connect'].includes(op)){
      if(op==='send'&&r.busy)throw Error('이미 처리 중인 대화입니다.')
      return driver(name,op==='send'?'post':'state',text).then(data=>{
        const {turn,enabled,read,publicAddress}=data
        if(turn&&!r.busy){
          const last=r.messages.at(-1)
          if(last?.id===turn.id)Object.assign(last,turn)
          else r.messages=[...r.messages.slice(-39),turn]
        }
        const last=r.messages.at(-1)
        if(!turn&&last?.id&&!last.reply)last.error='요청이 만료되었거나 취소되었습니다.'
        return structuredClone({...r,enabled,read,publicAddress,busy:r.busy||!!turn&&!turn.reply})
      })
    }
    if(driver===dispatch&&name!=='duet'&&['link','unlink','state'].includes(op)){
      return driver(name,op).then(data=>{
        if(op==='link')return data
        if(op==='unlink'){r.ready=false;r.error=''}
        if(op==='state'&&!r.busy){
          r.ready=data.ready
          if(r.ready)r.error=''
        }
        return structuredClone({...r,enabled:data.enabled,read:data.read})
      })
    }
    if(op==='clear'&&!r.busy)r.messages=[]
    else if(op==='connect'||op==='send'){
      if(r.busy)throw Error('이미 처리 중인 대화입니다.')
      if(op==='send'&&((name!=='bird'&&!r.ready)||typeof text!=='string'||!text.trim()||text.length>6000))throw Error('연결 상태와 입력 내용을 확인하세요.')
      void act(name,op,op==='send'?text:undefined).catch(()=>{})
    }else if(op!=='state')throw Error('대화 상태를 확인하세요.')
    return structuredClone(r)
  }
  return {api,ask:(name,text,stopped)=>act(name,'send',text,stopped)}
}
export const direct=channels()
