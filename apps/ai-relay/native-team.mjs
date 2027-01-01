import {randomBytes,timingSafeEqual} from 'node:crypto'

const hex=/^[a-f0-9]{64}$/
const marker=h=>h&&(Object.hasOwn(h,'x-ai-challenge')||Object.hasOwn(h,'x-ai-proof')||Object.hasOwn(h,'x-ai-ticket'))
const allowed=new Set(['host','connection','accept','accept-encoding','content-type',
  'content-length','x-ai-relay','x-ai-workflow','x-ai-challenge','x-ai-proof'])

// Return null for the existing route, false for a rejected proof, or a raw body verifier.
export function nativeGate(hub,sign){
  const tickets=new WeakMap()
  return (req,res,remote,proxy)=>{
    const {socket,headers:h}=req
    const ticket=tickets.get(socket)
    // Claim synchronously, before reading a body or accepting another pipelined request.
    tickets.delete(socket)
    if(!marker(h)&&!marker(proxy?.headers))return null
    if(remote||proxy||socket.remoteAddress!=='127.0.0.1'||socket.localAddress!=='127.0.0.1'||
      h.host!=='127.0.0.1:'+socket.localPort||
      Object.entries(req.headersDistinct).some(([key,values])=>!allowed.has(key)||values.length!==1))return false
    const nonce=h['x-ai-challenge'],proof=h['x-ai-proof']
    if(!hex.test(nonce))return false
    if(req.method==='GET'&&req.url==='/health'){
      if(proof!==undefined||h['x-ai-workflow']!==undefined||h['x-ai-relay']!==undefined||
        h['content-type']!==undefined||Number(h['content-length']??0)!==0)return false
      const id=randomBytes(32).toString('hex')
      const digest=sign('relay-service-v1\n'+hub+'\n'+nonce+'\n'+id)
      res.setHeader('x-ai-ticket',id)
      res.setHeader('x-ai-proof',digest.toString('hex'))
      tickets.set(socket,{id,nonce,until:performance.now()+5000})
      return null
    }
    if(req.method!=='POST'||req.url!=='/api'||h['x-ai-workflow']!=='1'||!hex.test(proof)||
      ticket?.nonce!==nonce||performance.now()>=ticket.until)return false
    return raw=>performance.now()<ticket.until&&timingSafeEqual(Buffer.from(proof,'hex'),
      sign('relay-action-v1\n'+hub+'\n'+nonce+'\n'+ticket.id+'\n',raw))
  }
}
