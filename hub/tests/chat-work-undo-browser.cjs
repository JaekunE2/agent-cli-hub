'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const conflictTabs=require('./native-conflict-tabs.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({dir,cli,server,open,show,read})=>{
  const file='테스트.txt',text='new\r\nkeep\r\n',later=text+'later';
  fs.writeFileSync(dir+'/'+file,text);
  const rows=fs.readFileSync(cli,'utf8').trim().split('\n').map(JSON.parse);
  rows[0].payload.cwd=dir;
  const event=type=>({type:'event_msg',payload:{type,turn_id:'edit'}});
  const patch=event('patch_apply_end');
  Object.assign(patch.payload,{success:true,call_id:'p',changes:{[file]:{unified_diff:'@@ -1 +1 @@\n-old\n+new'}}});
  rows.push(event('task_started'),patch,{type:'response_item',payload:{type:'message',role:'assistant',
    content:[{type:'output_text',text:'파일을 변경했습니다.'}]}},event('task_complete'));
  fs.writeFileSync(cli,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  const {pages:[p],errors,conflicts}=await conflictTabs(await open(1280),'/api/code/file',1);
  await show(p,'chat');
  const card=p.locator('[data-work-result]');
  await card.locator('summary').waitFor();
  if(!await card.evaluate(e=>e.open))await card.locator('summary').click();
  await card.locator('[data-work-file]').click();
  const foot=p.locator('.chat-work-undo');
  const button=name=>foot.getByRole('button',{name,exact:true});
  async function prepare(){
    await button('이 파일 변경 되돌리기').click();
    await button('되돌리기 확인').waitFor();
  }
  async function apply(hash,status){
    const reply=p.waitForResponse(r=>r.url().endsWith('/api/code/file')&&r.request().method()==='POST');
    await button('되돌리기 확인').press('Enter');
    const r=await reply,body=r.request().postDataJSON();
    a.equal(body.path,file);
    a.equal(body.force,undefined);
    a.equal(body.expectedHash,hash);
    a.equal(r.status(),status);
  }
  const get=async(op,version='')=>{
    const r=await server.api('code/'+op+'?'+new URLSearchParams({cwd:dir,path:file,version}));
    a.equal(r.status,200);
    return r.json();
  };
  await prepare();
  await button('취소').click();
  a.equal(read(file),text);
  const initial=await get('file');
  await prepare();
  const saved=await p.evaluate(body=>api('/api/code/file',{method:'POST',body,requireOk:true}),
    {cwd:dir,path:file,content:later,expectedHash:initial.hash});
  a.equal(read(file),later);
  await apply(initial.hash,409);
  await foot.getByText(/확인 중 파일이 변경/).waitFor();
  a.equal(read(file),later);
  const prior=(await get('history')).ids;
  a.equal(prior.length,1);
  await prepare();
  await apply(saved.hash,200);
  await foot.getByText(/되돌렸습니다/).waitFor();
  a.equal(read(file),'old\r\nkeep\r\nlater');
  const {ids}=await get('history');
  a.equal(ids.length,2);
  a.equal((await get('history',ids[0])).content,later);
  a.equal((await get('history',prior[0])).content,text);
  await p.mouse.click(5,5);
  await foot.waitFor({state:'detached'});
  a.deepEqual(errors,[]);
  a.deepEqual(conflicts,[0]);
  console.log('PASS Rust file undo, conflict, retry, backups and dismiss');
}).catch(e=>{console.error(e);process.exitCode=1});
