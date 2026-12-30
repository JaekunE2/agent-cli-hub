'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async(p,dir,h,key)=>{
  const server=require('node:http').createServer(q=>q.resume());
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const data=path.join(dir,'data'),cwd=path.join(dir,'fixture');
  fs.mkdirSync(cwd);fs.mkdirSync(data,{recursive:true});
  const url='http://127.0.0.1:'+server.address().port;
  fs.writeFileSync(path.join(data,'local-llm-servers.json'),JSON.stringify([{id:'test',models:['sample'],url}]));
  const actions=[{id:'wait',kind:'local',label:'검사',serverId:'test',model:'sample',prompt:'wait',timeoutSec:15},
    {id:'agent',kind:'agent',label:'요약',prompt:'test'}];
  const app={id:'ui-run',name:'검사 앱',type:'report',actions,cwd,session:{pinnedSessionId:'unknown'}};
  fs.writeFileSync(path.join(data,'apps.json'),JSON.stringify({apps:[app]}));
  try{
    await p.evaluate(()=>select({kind:'apps',id:'ui-run'}));
    for(const width of [360,1280]){
      await p.setViewportSize({width,height:800});
      await p.locator('#btnAppSession').waitFor();
      a.ok(await p.isDisabled('[data-action="agent"]'));
      a.match(await p.innerText('#btnAppSession'),/이어서/);
      a.ok(await p.locator('#appsBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'overflow '+width);
    }
    await p.click('[data-action="wait"]');
    await p.waitForSelector('#btnCancelRun');
    const active=(await (await h.api('apps/ui-run')).json()).app.activeRunId;
    a.ok(active);
    const [request]=await Promise.all([
      p.waitForRequest(r=>new URL(r.url()).pathname.endsWith('/cancel')),
      p.click('#btnCancelRun')
    ]);
    a.equal(new URL(request.url()).searchParams.get('runId'),active);
    await p.waitForSelector('#btnCancelRun',{state:'detached'});
    await p.locator('.app-run-log').filter({hasText:'중단됨'}).waitFor();
    a.equal((await (await h.api('apps/ui-run/runs')).json()).runs.length,1);
    console.log('PASS 360/1280 app session controls, run and cancel by ID, single history row');
  }finally{server.close();server.closeAllConnections()}
};
