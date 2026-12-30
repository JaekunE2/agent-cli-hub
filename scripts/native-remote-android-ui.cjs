'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async function check(p){
  const src=fs.readFileSync('hub/plugins/pickle/ui.js','utf8');
  const access=src.slice(src.indexOf('function pkAndroidAccess('),src.indexOf('function pkConnection('));
  a(access.length>500);
  await p.addScriptTag({content:access});
  for(const width of [360,1280]){
    await p.setViewportSize({width,height:740});
    await p.evaluate(()=>{
      const details=document.createElement('details');
      details.innerHTML='<summary>Android</summary><div role="status"></div>';
      document.body.replaceChildren(details);
      window.captured=[];
      window.api=async()=>({devices:[{
        id:'dev',stamp:'synthetic',label:'<img src=x>기기 A',target:'100.64.2.7:9012',scope:'off',remoteAllowed:true
      }]});
      window.confirmHubMessage=async()=>false;
      pkAndroidAccess(details,async(path,body)=>{captured.push({path,body});return {ok:true}});
    });
    await p.locator('summary').click();
    const select=p.locator('details select');
    await select.waitFor();
    a.equal(await p.locator('details img').count(),0);
    a.equal(await select.inputValue(),'off');
    await select.selectOption('remote');
    await p.waitForFunction(()=>!document.querySelector('details select').disabled);
    a.equal(await select.inputValue(),'off');
    a.deepEqual(await p.evaluate(()=>captured),[]);
    await p.evaluate(()=>{window.confirmHubMessage=async()=>true});
    for(const scope of ['local','remote','off']){
      await select.selectOption(scope);
      await p.waitForFunction(scope=>document.querySelector('details select').value===scope&&!document.querySelector('details select').disabled,scope);
    }
    a.deepEqual(await p.evaluate(()=>captured.map(c=>c.body.scope)),['local','remote','off']);
    a(await p.evaluate(()=>captured.every(x=>x.path.endsWith('/android/approve')&&x.body.id==='dev'&&x.body.confirm===true)));
    const area=await select.boundingBox();
    a(area.x>=0&&area.x+area.width<=width);
  }
};
