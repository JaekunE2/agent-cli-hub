'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({h,dir,key})=>{
  const root=dir+'/ai-usage',file=root+'/accounts.json';
  const db=dir+'/data/apps.json',old=fs.readFileSync(db);
  const headers={'x-token':key,'content-type':'application/json'};
  const get=async(agent,status=200,remote=false)=>{
    const r=await h.api('projects/accounts?agent='+agent,{
      headers:{...headers,...(remote?{'x-real-ip':'192.0.2.1'}:{})}});
    a.equal(r.status,status,agent);
    return (await r.json()).accounts;
  };
  const put=async(CLI,ACCOUNT,code)=>{
    const res=await h.api('apps/prefs',{method:'PUT',headers,
      body:JSON.stringify({settingValues:{CLI,ACCOUNT}})});
    a.equal(res.status,code,CLI+' / '+ACCOUNT);
  };
  const data=JSON.stringify({accounts:[
    {type:'codex',id:'cx',authPath:'unused',label:'팀 / 코덱스',extra:'hidden'},
    {type:'codex',id:'bad'},{type:'claude',id:'cl',credentialsPath:'unused'},
    {type:'claude-token',id:'extra',tokenPath:'unused'},
    {type:'gemini',id:'gm',keyPath:'unused',label:'지니'},
    {type:'gemini',id:'duplicate'},{type:'gemini',id:'duplicate'},
    {type:'gemini',id:'agyswap:fake'},{type:'cursor',id:'cursor'}
  ]});
  fs.mkdirSync(root,{recursive:true});
  fs.writeFileSync(file,'\ufeff'+data,{flag:'wx'});
  try{
    await get('codex',403,true);
    a.deepEqual(await get('codex'),[{id:'cx',label:'팀 / 코덱스'}]);
    a.deepEqual(await get('agy'),[{id:'gm',label:'지니'}]);
    a.deepEqual(await get('claude'),[{id:'cl',label:'cl'},{id:'extra',label:'extra'}]);
    a.deepEqual(await get('unknown'),[]);
    fs.writeFileSync(db,JSON.stringify({apps:[{id:'prefs',name:'CLI',type:'url',entryUrl:'https://example.invalid',
      settings:[{type:'cli-account',key:'ACCOUNT',cliSetting:'CLI'},
        {type:'select',key:'CLI',options:[{value:'codex'},{value:'agy'}],default:'codex'}]}]}));
    await put('codex','cx',200);
    const before=fs.readFileSync(db);
    await put('agy','cx',400);
    a.deepEqual(fs.readFileSync(db),before);
    await put('agy','gm',200);
    a.equal(fs.readFileSync(file,'utf8'),'\ufeff'+data);
    fs.writeFileSync(file,'{');
    await get('codex',503);
    await put('agy','gm',400);
    await put('agy','',200);
  }finally{fs.writeFileSync(db,old);fs.unlinkSync(file)}
};
