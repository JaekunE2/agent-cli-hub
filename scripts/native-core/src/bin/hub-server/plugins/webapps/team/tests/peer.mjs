import {createServer} from 'node:http'
import {handler} from '../../apps/ai-relay/http.mjs'
import assert from 'node:assert/strict'
let calls=0
const serve=handler(false,async b=>{
  assert.deepEqual(b,{action:'integrated',value:{question:'검증\n"팀"'}})
  return {ok:true,calls:++calls}
})
const server=createServer(async(req,res)=>{
  assert.equal(req.headers['x-token'],undefined)
  await serve(req,res)
  if(req.method==='POST')server.close()
})
server.listen(0,'127.0.0.1',()=>process.stdout.write(String(server.address().port)+'\n'))
server.setTimeout(3000)
setTimeout(()=>{process.exitCode=1;server.close()},7000).unref()
