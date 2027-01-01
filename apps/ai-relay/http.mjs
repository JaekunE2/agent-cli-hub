import {direct} from './direct.mjs'
import {hub} from './config.mjs'
import {authorized,nativeTeam} from './integrated-agents.mjs'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
export function handler(remote,api){
  const files={'/':remote?'chat.html':'index.html','/style.css':'style.css',
    '/client.js':remote?'chat.js':'admin.js'}
  if(!remote)for(const name of ['team.js','hub-apps.js','app-output.js','integrated-ui.js','integrated-avatar.js','integrated-team.webp','integrated-form.js','integrated-board.js','integrated-direct.js','integrated.css'])files['/'+name]=name
  return async(req,res,proxy)=>{
    const send=(status,obj)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(obj))
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',remote?
      "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'":
      `frame-ancestors 'self' http://127.0.0.1:${hub} http://localhost:${hub}`)
    const h=proxy?.headers??req.headers,path=proxy?.path??req.url.split('?')[0]
    try{
      const verify=nativeTeam(req,res,remote,proxy)
      if(verify===false||(!remote&&h.host!=='127.0.0.1:'+(proxy?4792:req.socket.localPort)))return send(403,{})
      if(req.method==='GET'&&Object.hasOwn(files,path)){
        const type=path.endsWith('.webp')?'image/webp':path==='/'?'text/html':path.endsWith('css')?'text/css':'text/javascript'
        const data=readFileSync(new URL(files[path],import.meta.url))
        return res.writeHead(200,{'content-type':type+(type.startsWith('text/')?'; charset=utf-8':'')}).end(!remote&&path==='/'?data.toString().replace('127.0.0.1:7777','127.0.0.1:'+hub):data)
      }
      if(!remote&&path==='/health')return send(200,{id:'ai-relay',ok:true,integrated:true,engine:'conversation',teamApi:1,hub})
      if(req.method!=='POST'||path!=='/api'||h['x-ai-relay']!=='1'||
        h['content-type']!=='application/json'||h['sec-fetch-site']==='cross-site'||
        (!remote&&h.origin&&h.origin!=='http://'+h.host))return send(403,{})
      const chunks=[]
      let bytes=0
      for await(const chunk of req){
        const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)
        if((bytes+=data.length)>180000)return send(413,{error:'요청 크기 초과'})
        chunks.push(data)
      }
      const raw=Buffer.concat(chunks,bytes)
      if(verify&&!verify(raw))return send(403,{})
      const body=raw.toString('utf8')
      if(body.length>60000)return send(413,{error:'요청 크기 초과'})
      const input=JSON.parse(body)
      if(!input||typeof input!=='object')return send(400,{})
      const team=['integrated','direct','mission'].includes(input.action)
      if(verify?!team:team&&(remote||!authorized(h['x-token'])))return send(403,{error:'Hub에서 통합 AI 사용을 열어 주세요.'})
      send(200,input.action==='direct'?await direct.api(input.value):await api(input))
    }catch(e){
      send(400,{error:e.code==='EADDRINUSE'?'사용 중인 포트입니다.':/^[가-힣]/.test(e.message)?e.message:'요청을 처리하지 못했습니다.'})
    }
  }
}

// Support an already running pre-team worker without starting another Muse or relay poller.
let tasks
export async function serveLegacy(req,res,path,headers){
  const origin='http://127.0.0.1:4792'
  const probe=p=>fetch(origin+p,{redirect:'error',signal:AbortSignal.timeout(2500)})
  const health=await (await probe('/health')).json()
  if(health.id!=='ai-relay'||health.hub!==hub||health.teamApi)return false
  const asset=await probe('/integrated-ui.js')
  await asset.body?.cancel()
  if(asset.status!==403)return false
  if(req.method==='GET'){
    if(!/^\/(?:integrated(?:-team\.webp|-(?:form|board|ui|direct|avatar)\.js|\.css)|muse\/ui\.js)$/.test(path))return false
    const data=readFileSync(new URL('.'+path,import.meta.url))
    res.writeHead(200,{'content-type':path.endsWith('.webp')?'image/webp':path.endsWith('.css')?'text/css':'text/javascript','cache-control':'no-store'})
    res.end(data)
    return true
  }
  if(req.method!=='POST'||path!=='/api'||headers['x-ai-workflow']!=='1')return false
  tasks??=import('./control.mjs').then(({controller})=>controller(join(homedir(),'.agent-cli-hub','apps','ai-relay'),undefined,true))
  const api=await tasks
  await handler(false,api)(req,res,{path,headers})
  return true
}
