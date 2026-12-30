'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const cwd=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'native-gemini-'));
const dir=cwd+'/data/gemini-chat',key=randomUUID(),id='gemini-'+randomUUID();
async function run(){
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(cwd+'/.token',key);
  const save=(name,data)=>fs.writeFileSync(dir+'/'+name+'.json',JSON.stringify(data));
  const chat={id,model:'gemini-test',cwd:'private',account:'private',updatedAt:1234567,contents:[
    {role:'user',parts:[{text:'첫 질문'}]},
    {role:'model',parts:[{text:'private',thought:true},{text:'답'},{inlineData:{data:'private'}},{text:'변'}]}
  ]};
  save(id,chat);
  save('gemini-'+randomUUID(),chat);
  const moved='gemini-'+randomUUID();
  save(moved,{...chat,id:moved,cli:{sessionId:randomUUID()}});
  const huge='gemini-'+randomUUID();
  save(huge,{...chat,id:huge});
  fs.appendFileSync(dir+'/'+huge+'.json',' '.repeat(8*1024*1024));
  const h=await require('./native-server-fixture.cjs')(cwd,key,null,null,true);
  try{
    async function get(path,status=200){
      const res=await h.api(path);
      assert.equal(res.status,status,path);
      return res.json();
    }
    const url='gemini-chat?id='+id;
    assert.equal((await h.api(url,{headers:{}})).status,401);
    assert.deepEqual((await get('recent?agent=gemini')).sessions.map(s=>s.sessionId),[id]);
    assert.deepEqual((await get('gemini-chat')).chats.map(s=>s.id),[id]);
    const view=await get(url);
    assert.equal(view.readOnly,true);
    await require('./check-gemini-readonly.cjs')(view);
    assert.equal((await h.api(url,{method:'POST'})).status,405);
    assert(!JSON.stringify(view.messages).includes('private'));
    assert.deepEqual(view.messages,[{role:'user',text:'첫 질문'},{role:'assistant',text:'답변'}]);
    assert.deepEqual((await get('transcript?id='+id)).messages,view.messages);
    await get('gemini-chat?id=gemini-..%2Fother',400);
    await get('gemini-chat?id='+moved,404);
    await get('gemini-chat?id='+huge,404);
    save(id,{...chat,id:moved});
    await get(url,404);
    save(id,chat);
    fs.writeFileSync(cwd+'/data/projects.json',JSON.stringify({hidden:[id]}));
    await get(url,404);
    assert.deepEqual((await get('gemini-chat')).chats,[]);
    console.log('PASS native Gemini history, filtering, ID isolation, size cap and hidden sessions');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
