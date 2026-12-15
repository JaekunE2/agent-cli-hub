import test from 'node:test'
import assert from 'node:assert/strict'
import {markdown} from './markdown.mjs'
import {muse} from './muse/muse.mjs'
import {attachments} from './muse/files.mjs'
import {pack} from './background/message.mjs'
import {peers} from './peers.mjs'

const text='  안녕하세요 😀\r\n'.repeat(1200)
const image={name:'사진.png',size:3,buffer:'AP+A'}
test('긴 원문과 이미지의 바이트, 형식 보존',async()=>{
  assert.deepEqual(markdown('가'.repeat(5000)),{text:'가'.repeat(5000)})
  const driver={status:async()=>({loggedIn:true}),chat:async(prompt,{files})=>{
    assert.equal(prompt,markdown(text).text)
    assert.equal(files.length,2)
    assert.equal(files[0].mimeType,'image/png')
    assert.equal(files[0].buffer.toString('base64'),image.buffer)
    assert.equal(files[1].mimeType,'text/markdown')
    assert.equal(files[1].buffer.toString(),text)
    return {reply:'ok'}
  }}
  assert.equal((await muse(driver,'chat',{text,files:[image]})).reply,'ok')
  assert.deepEqual(attachments([image,image]).map(f=>f.name),['사진.png','사진 (2).png'])
  for(const list of [[{...image,size:4}],[{...image,name:'../a'}],[{...image,buffer:'????'}],Array(11).fill(image)])
    assert.throws(()=>attachments(list))
})
test('백그라운드 전달에도 출처와 파일 참조 유지, 실패 시 중단',async()=>{
  const source='[Pickle 수집 데이터 · P1 · 왕복 1/10 · 출처:외부웹]\n'
  const d=await pack('/api/dots/send',{message:source+text,relayKey:'a'})
  assert.equal(d.route,'/api/dots/send-files')
  assert.ok(d.body.message.startsWith(source))
  assert.equal(Buffer.from(d.body.files[0].buffer,'base64').toString(),source+text)
  const body={text:text+'@F1',id:'P1'}
  const r=await pack('/api/plugins/pickle/say',body,async(path,{body:b})=>{
    assert.equal(b.toString(),body.text)
    return {size:b.length,id:'F2'}
  })
  assert.match(r.body.text,/@F2 .*@F1/)
  await assert.rejects(pack('/api/plugins/pickle/add',body,async()=>({})))
})
test('긴 릴레이는 Markdown 안내문으로 Dots 수신 확인',async()=>{
  let sent=false
  const ask=await peers(1,()=>false,null,async(name,action)=>{
    if(name==='muse')return {context:'m'}
    if(action==='send'){sent=true;return}
    return {relayKey:'d',messages:sent?[{id:1,from:'user',text:markdown(text).text},{id:2,from:'dot',text:'ok'}]:[]}
  },async()=>{})
  assert.equal(await ask('Dots',text),'ok')
})
