'use strict';
const fs = require('node:fs'), a = require('node:assert/strict');
module.exports = async ({h,dir,key})=>{
  const get = async path=>{
    const r = await h.api('adapters'+path);
    a.equal(r.status,200);
    return r.json();
  };
  const reload = async ()=>{
    const r = await h.api('adapters/reload',{method:'POST'});
    a.equal(r.status,200);
    return r.json();
  };
  const builtins = ['claude','codex','agy','cursor'].map(id=>{
    const {label,shortLabel,commandNames,capabilities}=require('../hub/adapters/'+id+'.js');
    return {id,label,shortLabel,commandNames,capabilities,builtin:true};
  });
  const initial=await get('?command=C%3A%5CBin%5CCODEX.exe');
  a.deepEqual(initial.adapters,builtins);
  a.equal(initial.matched,'codex');
  const root=dir+'/local/adapters/';
  fs.mkdirSync(root,{recursive:true});
  const rec={id:'sample',label:'Sample',commandNames:['sample.exe'],capabilities:{modelFlag:true},extra:'internal'};
  fs.writeFileSync(root+'sample.json',JSON.stringify(rec));
  fs.writeFileSync(root+'conflict.json',JSON.stringify({...rec,id:'dupe',commandNames:['codex']}));
  fs.writeFileSync(root+'broken.json','{');
  fs.writeFileSync(root+'old.js','throw new Error("do not evaluate")');
  a.equal((await get('?command=sample.exe')).matched,null);
  const denied=await h.api('adapters/reload',{method:'POST',headers:{'x-token':key,'x-hub-relay-role':'full'}});
  a.equal(denied.status,403);
  const fresh=await reload();
  a.deepEqual(fresh.loaded,['sample']);
  a.equal(fresh.skipped,3);
  a.equal(fresh.adapters[4].capabilities.modelFlag,true);
  a.equal(fresh.adapters[4].extra,undefined);
  a.equal((await get('?command=sample.exe')).matched,'sample');
  fs.unlinkSync(root+'sample.json');
  a.deepEqual((await reload()).adapters,builtins);
};
