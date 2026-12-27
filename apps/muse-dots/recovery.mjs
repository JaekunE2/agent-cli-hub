// Only the server's idle loop or a request owning the Muse lock may run this.
export function recovery(link,reload,now=Date.now){
  let due=0,backoff=5000
  const reset=()=>{due=0;backoff=5000}
  return async function maintain(){
    const state=await link()
    if(state.connected!==false){
      if(state.connected)reset()
      return state
    }
    // Let Muse finish its own handshake before considering a page reload.
    if(state.opening||now()<due)return state
    let next=state
    try{
      const notice=await reload()
      if(notice)return {...state,notice}
      next=await link(5000)
      return next
    }catch{
      return {...state,notice:'Muse 자동 연결 실패 · 잠시 후 다시 시도합니다.'}
    }finally{
      if(next.connected)reset()
      else{
        due=now()+backoff
        backoff=Math.min(60000,backoff*2)
      }
    }
  }
}
