'use strict';
const key={id:'key-a',type:'gemini',provider:'Gemini',label:'Studio API',plan:'API',ok:true,
  meters:[{name:'Key',usedPercent:null}]};
const group={name:'Gemini Models',weekly:29};
const email='nova@example.invalid',other='orbit@example.invalid';
const active={name:'Nova',id:'agyswap:'+email,email,active:true,plan:'Google AI Pro',groups:[group]};
const standby={name:'Orbit',id:'agyswap:'+other,email:other,active:false,plan:'Google AI Plus',
  groups:[],error:'Quota unavailable'};
const quota={account:'unrelated@example.invalid',groups:[{name:'Foreign quota',weekly:99},{name:'Other quota',fiveH:98}]};
const result={ok:true,swapAvailable:true,swapAccounts:[active,standby],quota};

module.exports=()=>{
  const mock={active,standby,group,result,requests:[],unexpected:[],reply:()=>result};
  mock.setup=async p=>{
    await p.clock.install();
    await p.route(/\/api\/overview(?:\?|$)/,async route=>{
      const response=await route.fetch(),json=await response.json();
      json.features={...json.features,agy:true};
      await route.fulfill({response,json});
    });
    await p.route(/\/api\/(usage|agy|codex|switch)(\/|\?|$)/,async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname;
      let json={ok:true,accounts:{},candidates:[]};
      if(mock.readOnly && (request.method()!=='GET'||url.searchParams.has('force')||
        !['/api/usage','/api/agy/quota'].includes(path))) mock.unexpected.push(path);
      if(path==='/api/usage')json={available:true,accounts:mock.usage||[key],generatedAt:Date.now()};
      if(path==='/api/usage/accounts')json={accounts:[key],detected:[]};
      if(path==='/api/agy/quota'||path==='/api/agy/usage'){
        const tag=request.method()+' '+path+(url.searchParams.has('force')?' force':'');
        mock.requests.push(tag);
        json=await mock.reply(tag);
      }else if(request.method()!=='GET')mock.unexpected.push(path);
      await route.fulfill({json});
    });
  };
  return mock;
};
