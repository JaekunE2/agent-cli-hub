'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

require('./phase-fixture.cjs')(dir=>{
  const root=path.join(dir,'editor');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,'note.txt'),'a\r\nb');
  return root;
},async({data:root,open,server,errors})=>{
  const file=path.join(root,'note.txt'),writes=[];
  const disk=()=>fs.readFileSync(file,'utf8');
  const read=async(op,params={})=>{
    const res=await server.api('code/'+op+'?'+new URLSearchParams({cwd:root,path:'note.txt',...params}));
    assert.equal(res.status,200);
    return res.json();
  };
  const page=async width=>{
    const p=await open(width,null,width<700);
    await p.route('**/api/code/**',r=>{
      const req=r.request(),query=new URL(req.url()).searchParams;
      const body=req.method()==='POST'?req.postDataJSON():null;
      const scoped=body?body.cwd===root&&body.path==='note.txt':query.get('cwd')===root;
      return scoped?r.fallback():r.abort();
    });
    p.on('response',r=>{
      if(r.request().method()==='POST'&&new URL(r.url()).pathname.startsWith('/api/code/'))writes.push(r);
    });
    await p.evaluate(async cwd=>{window.ed=HUB_CODE.open({cwd});await ed.openFile('note.txt')},root);
    assert.equal(await p.locator('[data-cw-ta]').inputValue(),'a\nb');
    return p;
  };
  const base=await read('file');
  const mobile=await page(360),pc=await page(1280);
  const notices=[];
  mobile.on('console',m=>{
    if(m.type()==='error'&&m.location().url===new URL('/api/code/file',mobile.url()).href)notices.push(m.text());
  });
  const done=p=>p.waitForFunction(()=>!ed.isSaving()&&!ed.hasUnsaved());
  await pc.fill('[data-cw-ta]','PC\n첫 번째');
  await pc.click('[data-cw-save]');
  await done(pc);
  assert.equal(disk(),'PC\r\n첫 번째');

  await mobile.fill('[data-cw-ta]','휴대폰\n둘');
  await mobile.tap('[data-cw-save]');
  const confirm=mobile.locator('.hub-confirm [value=ok]');
  await confirm.waitFor();
  fs.writeFileSync(file,'바뀐 파일');
  await confirm.tap();
  await mobile.waitForFunction(()=>!ed.isSaving()&&ed.hasUnsaved());
  assert.equal(disk(),'바뀐 파일');
  assert.equal(await mobile.inputValue('[data-cw-ta]'),'휴대폰\n둘');
  await mobile.tap('[data-cw-save]');
  await confirm.tap();
  await done(mobile);
  assert.equal(disk(),'휴대폰\r\n둘');

  await mobile.tap('[data-cw-history]');
  const version=await mobile.inputValue('[data-history-version]');
  await mobile.tap('[data-history-restore]');
  await confirm.tap();
  await mobile.waitForFunction(()=>document.querySelector('[data-cw-ta]').value==='바뀐 파일');
  await done(mobile);
  assert.equal(disk(),'바뀐 파일');
  assert.deepEqual(writes.map(r=>r.status()),[200,409,409,409,200,200]);
  const bodies=writes.map(r=>r.request().postDataJSON());
  assert(bodies.every(b=>!b.force));
  const [saved,conflict,race,retry,phone]=await Promise.all(writes.map(r=>r.json()));
  assert(base.hash&&saved.hash&&race.currentHash&&phone.hash);
  assert.equal(conflict.currentHash,saved.hash);
  assert.notEqual(race.currentHash,saved.hash);
  assert.equal(retry.currentHash,race.currentHash);
  assert.deepEqual(bodies.map(b=>b.expectedHash),[base.hash,base.hash,saved.hash,base.hash,race.currentHash,phone.hash]);
  assert.equal(bodies[5].action,'restore');
  assert.equal(bodies[5].id,version);
  const {ids}=await read('history');
  assert.equal(ids[1],version);
  const versions=await Promise.all(ids.map(version=>read('history',{version})));
  assert.deepEqual(versions.map(v=>v.content),['휴대폰\r\n둘','바뀐 파일','a\r\nb']);

  // Chromium reports each expected conflict as a resource error. Account for those three only.
  assert.deepEqual(notices,Array(3).fill('Failed to load resource: the server responded with a status of 409 (Conflict)'));
  assert.deepEqual(errors.splice(0,3),notices);
  console.log('PASS concurrent desktop and mobile saves, conflict recovery and version restore');
}).catch(e=>{console.error(e);process.exitCode=1;});
