import test from 'node:test'
import assert from 'node:assert/strict'
import {app} from './server.mjs'
import {bridge} from './bridge.mjs'
import {once} from 'node:events'

test('세션 초안만 허용',async()=>{
  const calls=[]
  const request=async(path,data)=>{
    if(path==='overview')return {terms:[{codex:true,exited:null,id:7}]}
    calls.push(data)
    return {}
  }
  for(const data of [{id:8,text:'a'},{id:7,text:'a\rb'},{id:7,text:'메모'}])
    await bridge('draft',data,request)
  assert.deepEqual(calls,[{id:7,text:'메모',submit:false}])
})

test('같은 계정의 동시 복원만 공유하고 다른 계정과 전송 요청은 분리한다',async t=>{
  let reads=0
  const server=app(id=>({
    status:async()=>({loggedIn:true}),
    readChat:async()=>{
      reads++
      await new Promise(resolve=>setTimeout(resolve,150))
      return {messages:[{role:'assistant',text:String(id)}]}
    }
  })).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const post=(account,path='restore')=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
    method:'POST',headers:{'x-muse-dots':'1','content-type':'application/json'},body:JSON.stringify({account})
  })
  const [a,b,c,d]=await Promise.all([post(1),post(1),post(2),post(1,'chat')])
  assert.deepEqual([a.status,b.status,c.status,d.status],[200,200,409,409])
  assert.deepEqual(await a.json(),await b.json())
  assert.equal(reads,1)
  assert.equal((await (await post(2)).json()).messages[0].text,'2')
})

test('Muse',async t=>{
  const accounts=new Set()
  let sent
  const driver=id=>({
    status:async()=>({loggedIn:accounts.has(id)}),
    login:async ms=>({loggedIn:ms===300000&&!!accounts.add(id)}),
    chat:async(text,opts)=>{sent=opts;return {reply:'응답 '+text}},
    listChats:async()=>({chats:[{title:'이전 대화',index:0}]}),
    openChat:async()=>{},
    readChat:async()=>({messages:[{role:'assistant',text:'지난 답변'}]}),
    newChat:async()=>({fresh:true})
  })
  const server=app(driver,async()=>({sessions:[{id:7,title:'테스트'}]})).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(origin)).text()
  assert.match(html,/<title>Muse<\/title>/)
  assert.match(html,/<strong>Muse<\/strong>/)
  const post=async(path,data={},from=origin)=>fetch(origin+'/'+path,{
    method:'POST',headers:{origin:from,'x-muse-dots':'1','content-type':'application/json'},
    body:JSON.stringify({account:1,...data})
  })
  assert.equal((await post('login',{},'https://example.org')).status,403)
  assert.equal((await (await post('chat',{text:'a'})).json()).ready,false)
  if(process.env.MUSE_UI_TEST){
    const {check}=await import('./browser-test.mjs')
    await check(t,origin)
    assert.equal(sent.files[0].name,'test.txt')
  }else{
    await post('login')
    assert.equal((await (await post('status',{account:2})).json()).ready,false)
    await post('chat',{text:'질문',file:{path:'private.txt'}})
    assert.equal(sent,undefined)
    const text='한글 확인 “서울” · 테스트 🧪 73'
    assert.equal((await (await post('chat',{text})).json()).reply,'응답 '+text)
  }
})
