'use strict';
const a=require('node:assert/strict');
module.exports=async req=>{
  const web={id:'web',name:'Web',type:'url',entryUrl:'http://127.0.0.1:{{PORT}}/',
    settings:[{key:'PORT',type:'number',default:'7000'},{key:'SECRET',type:'secret',required:true}]};
  await req('POST','',web,400);
  await req('POST','',{...web,entryUrl:'javascript:noop()'},400);
  await req('POST','',{...web,settingValues:{SECRET:'hidden-fixture',PORT:'7333'}});
  const first=(await req('GET','/web')).app;
  a.equal(first.env.SECRET,undefined);
  a.equal(first.settings[1].configured,true);
  a.equal(first.cwd,'');
  a.equal(first.viewUrl,'http://127.0.0.1:7333/');
  await req('PUT','/web',{settingValues:{PORT:'bad'}},400);
  await req('PUT','/web',{settingValues:{PORT:'7444'}},403,true);
  const next=(await req('PUT','/web',{settingValues:{PORT:'7444'}})).app;
  a.equal(next.settings[1].configured,true);
  a.equal(next.viewUrl,'http://127.0.0.1:7444/');
  await req('POST','',{...web,id:'import',settingValues:{SECRET:'hidden-fixture'}});
  a.equal((await req('GET','/import')).app.id,'import');
};
