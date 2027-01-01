'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({request,search,cwd,dir})=>{
  const now=new Date();
  const date=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const daily=(op,status)=>request('daily',{op,date},status);
  await daily('create',400);
  for(const text of ['동기화는 기각하기로 했습니다. 이유는 비용입니다.','동기화는 다시 채택하기로 결정했습니다.',
    '업로드 실패','업로드 오류 해결','평범한 내용','password=syntheticPrivateValue']){
    await request('save',{text});
  }
  const res=await search('동기화');
  a.equal(res.items.length,1);
  a.equal(res.items[0].kind,'변경된 결정');
  const [current,old]=res.items[0].sources;
  a.equal(old.kind,'기각된 결정');
  a.match((await search('동기화',{sourceKey:old.key})).text,/비용/);
  a.equal((await daily('enable')).enabled,true);
  const created=await daily('create');
  a.ok(created.items.some(i=>i.category==='결정'));
  a.ok(created.items.some(i=>i.category==='실패'));
  a.ok(created.items.some(i=>i.category==='해결'));
  a.equal((await daily('create')).duplicate,true);
  const folder=path.join(dir,'.agent-cli-hub','Project Memory');
  const root=path.join(folder,fs.readdirSync(folder)[0]);
  const index=fs.readFileSync(path.join(root,'.daily-'+date+'.json'),'utf8');
  a.ok(!index.includes('동기화'));
  await request('remove',{id:old.id});
  a.ok(!(await daily('view')).items.some(i=>i.id===old.id));
  a.equal((await daily('cancel')).saved,false);
  a.ok(fs.existsSync(path.join(root,current.id)));
  await daily('disable');
  await daily('create',400);
};
