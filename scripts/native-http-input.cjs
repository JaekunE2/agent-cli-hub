'use strict';
const a=require('node:assert/strict');
module.exports=async({host,key,get})=>{
  const read=headers=>host.api('auth/cookie',{headers});
  const own={'x-token':key};
  a.equal((await read({})).status,401);
  a.equal((await read({'x-token':key+'x'})).status,401);
  a.equal((await read({...own,origin:'https://example.invalid'})).status,401);
  a.equal((await read({...own,'sec-fetch-site':'cross-site'})).status,401);
  const login=await read(own);
  a.equal(login.status,200);
  const raw=login.headers.get('set-cookie');
  a(raw?.includes('HttpOnly; SameSite=Strict')&&!raw.includes(key));
  const cookie=raw.split(';')[0];
  a.equal((await host.api('work-summary',{headers:{cookie}})).status,200);
  a.equal((await host.api('work-summary?t='+encodeURIComponent(key),{headers:{}})).status,200);
  const headers={...own,'content-type':'application/json'};
  const post=async(body,status,h=headers,route='schedules/preview')=>{
    const r=await host.api(route,{headers:h,method:'POST',body});
    const s=await r.text();
    a(!s.includes(key)&&!s.includes(cookie));
    a.equal(r.status,status,route);
    return s;
  };
  const ok=JSON.stringify({trigger:{kind:'interval',everyMinutes:5}});
  await post(ok,200);
  await post(ok,403,{...headers,'x-hub-relay-internal':'1'});
  await post('{}',400,own);
  await post('[]',400);
  await post(Buffer.from([123,34,0xff,34,58,49,125]),400);
  const tooLarge=' '.repeat(65536)+'{}';
  a.equal(JSON.parse(await post(tooLarge,413)).code,'BODY_TOO_LARGE');
  await post(tooLarge,413,headers,'projects/sample/collab/join');
  const remote=await get('/api/auth/cookie',{},'GET','full');
  a.equal(remote.status,403);
  a(!remote.body?.includes(key)&&!remote.body?.includes(cookie));
  console.log('PASS local authorization, strict cookie, JSON/UTF-8 boundaries and remote cookie isolation');
};

