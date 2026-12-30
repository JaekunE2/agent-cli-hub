'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
module.exports=async({h,dir,key,write})=>{
  const id='chat-'+randomUUID(),source='data/structured-chat/'+id+'.json';
  const rows=[['user','질문 <external_codex_apps_x>secret test</external_codex_apps_x>'],
    ['tool','skip tool'],['assistant','⚙ skip card'],['assistant','결론']].map(([role,text])=>({role,text}));
  const doc={id,title:'참조 테스트',agent:'codex',cwd:dir,messages:rows};
  write(source,doc);
  const api=async(value,status=200)=>{
    const post=typeof value!=='string';
    const r=await h.api('session/reference'+(post?'':'?'+value),post?{
      method:'POST',body:JSON.stringify(value),headers:{'x-token':key,'content-type':'application/json'}
    }:{});
    const result=await r.json();a.equal(r.status,status,result.error||'session reference');return result;
  };
  const ref=await api({sessionId:id}),name=path.basename(ref.path);
  const body=fs.readFileSync(ref.path,'utf8');
  a.equal(path.normalize(path.dirname(ref.path)),path.join(dir,'data/project-prompts'));
  a.equal(name,'session-ref-'+createHash('sha256').update(body).digest('hex').slice(0,24)+'.md');
  a.equal((await api({sessionId:id})).path,ref.path);
  a.equal((await api('id='+id)).title,doc.title);
  a.equal((await api('name='+name+'&meta=1')).content,undefined);
  a.equal((await api('name='+name)).content,body);
  a.doesNotMatch(body,/secret test|skip/);
  a.match(body,/질문[\s\S]*결론/);
  await api('name=..%2F'+name,404);
  write('data/projects.json',{hidden:[id]});
  await api('name='+name,404);await api({sessionId:id},404);
  write('data/projects.json',{hidden:[]});
  fs.appendFileSync(ref.path,'tampered');
  await api('name='+name,404);await api({sessionId:id},409);
  a.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,source),'utf8')),doc);
  a.deepEqual(fs.readdirSync(path.dirname(ref.path)),[name]);
  console.log('Session reference snapshot checks passed');
};
