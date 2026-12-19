// A virtualized conversation can remove an old turn as it adds a new one.
// Match the last user message and its neighbor instead of trusting row counts.
function snapshot({sel,prompt}){
  const rows=[...document.querySelectorAll(sel.message)]
  const role=node=>node?.getAttribute('data-message-role')
  const text=node=>node?.innerText||node?.textContent||''
  const normalize=s=>s.replace(/\s+/g,' ').trim()
  const index=rows.findLastIndex(node=>role(node)==='user')
  const user=rows[index]
  if(!user||normalize(text(user).replace(/^\s*(?:나|You|User message)\s*[:：]\s*/i,''))!==normalize(prompt))return null
  const id=user.getAttribute('data-message-id')||user.id
  const previous=rows[index-1]
  const answer=rows.slice(index+1).find(node=>role(node)==='assistant')
  const stop=document.querySelector(sel.stopButton)
  return {key:id||normalize(text(previous)).slice(-512),reply:text(answer),
    stop:stop?.getClientRects().length&&getComputedStyle(stop).visibility!=='hidden'?1:0}
}

export async function watchTurn(page,sel,prompt){
  const read=()=>page.evaluate(snapshot,{sel,prompt})
  const prior=await read()
  const check=async()=>{
    const current=await read()
    if(!current||prior&&prior.key===current.key)return null
    return current
  }
  // A local bubble can appear even if the provider rejects the request.
  const failures=new Map()
  const response=r=>{
    if(r.status()<400||r.request().method()!=='POST')return
    const url=new URL(r.url())
    if(url.origin!==new URL(page.url()).origin||!url.pathname.startsWith('/api/'))return
    if(r.request().postData()?.includes(JSON.stringify(prompt)))check.rejected=r.status()
    // Streaming retries can omit the prompt. Report a degraded service,
    // never claim that this specific message was rejected.
    if(r.status()>=500){
      const count=(failures.get(url.pathname)||0)+1
      failures.set(url.pathname,count)
      if(count>=3)check.serviceError=r.status()
    }
  }
  page.on('response',response)
  check.dispose=()=>page.off('response',response)
  return check
}
