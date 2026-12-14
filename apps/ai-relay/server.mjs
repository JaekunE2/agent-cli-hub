import {createServer} from 'node:http'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {local} from './config.mjs'
import {controller} from './control.mjs'
import {handler} from './http.mjs'
import {app as museApp} from './muse/server.mjs'
import background from './background/server.js'
import {once} from 'node:events'

const root=join(homedir(),'.agent-cli-hub','apps','ai-relay')
const muse=museApp()
const api=await controller(root)
const main=handler(false,api)
const server=createServer((req,res)=>{
  if(req.url.startsWith('/muse/')){
    req.url=req.url.slice(5)
    return muse.emit('request',req,res)
  }
  return main(req,res)
})
// Keep existing local clients compatible, but start only one worker and one poller.
await once(muse.listen(4791,local),'listening')
await once(background.listen(),'listening')
server.listen(4792,local,api.start)
