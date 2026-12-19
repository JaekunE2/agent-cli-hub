import {hub} from './config.mjs'
import {readFileSync} from 'node:fs'
export function handler(remote,api){
  const files={'/':remote?'chat.html':'index.html','/style.css':'style.css',
    '/client.js':remote?'chat.js':'admin.js'}
  if(!remote)for(const name of ['team.js','hub-apps.js','app-output.js'])files['/'+name]=name
  return async(req,res)=>{
    const send=(status,obj)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(obj))
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',remote?
      "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'":
      `frame-ancestors 'self' http://127.0.0.1:${hub} http://localhost:${hub}`)
    const h=req.headers,path=req.url.split('?')[0]
    if(!remote&&h.host!=='127.0.0.1:'+req.socket.localPort)return send(403,{})
    try{
      if(req.method==='GET'&&Object.hasOwn(files,path)){
        const type=path==='/'?'text/html':path.endsWith('css')?'text/css':'text/javascript'
        const data=readFileSync(new URL(files[path],import.meta.url))
        return res.writeHead(200,{'content-type':type+'; charset=utf-8'}).end(!remote&&path==='/'?data.toString().replace('127.0.0.1:7777','127.0.0.1:'+hub):data)
      }
      if(!remote&&path==='/health')return send(200,{id:'ai-relay',ok:true,integrated:true,engine:'conversation',hub})
      if(req.method!=='POST'||path!=='/api'||h['x-ai-relay']!=='1'||
        h['content-type']!=='application/json'||h['sec-fetch-site']==='cross-site'||
        (!remote&&h.origin&&h.origin!=='http://'+h.host))return send(403,{})
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        body+=chunk
        if(body.length>60000)return send(413,{error:'요청 크기 초과'})
      }
      const input=JSON.parse(body)
      if(!input||typeof input!=='object')return send(400,{})
      send(200,await api(input))
    }catch(e){
      send(400,{error:e.code==='EADDRINUSE'?'사용 중인 포트입니다.':/^[가-힣]/.test(e.message)?e.message:'요청을 처리하지 못했습니다.'})
    }
  }
}
