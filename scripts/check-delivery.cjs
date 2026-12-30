'use strict';
const path=require('node:path');
const assert=require('node:assert/strict');
const pkg=require('node:module').createRequire(path.resolve(process.argv[2],'payload/hub/server.js'));
const native=pkg('../runtime/hub-native.node'),js=require('../hub/dispatch-policy');
let count=0;
function check(key,...args){
  assert.deepEqual(native[key](...args),js[key](...args));
  count++;
}
const msg={created:2,since:1,meeting:false,duplicate:false,session:'a',recipient:'a',
  sender:'b',task:'t',requested:'t',delegated:false,kind:'question',delivered:true,stale:false};
for(const kind of ['question','reply','other'])for(const patch of [
  {},{meeting:true,created:1},{created:1},{created:0},{requested:'x'},{requested:''},
  {duplicate:true},{delegated:true},{sender:'a'},{recipient:'c'},{stale:true},{delivered:false}
])check('canDeliver',{...msg,kind,...patch});

const item={id:'A',revision:2,archived:false,session:'dest',trigger:''};
const job={schedule:'A',id:'job',revision:2,uncertain:false,busy:false,failed:true,parent:'',source:''};
const parent={...job,schedule:'B',id:'pre',failed:false};
const child={...job,source:'B',parent:'pre'};
for(const runs of [[],[job],[job,{...job,busy:true}],[job,{...parent,uncertain:true}],
  [child,parent],[child],[child,{...parent,id:'late'},parent],[{...job,failed:false},job],
  [{...job,revision:3}],[{...job,busy:true}]]) {
  for(const patch of [{},{archived:true},{revision:1},{trigger:'dest'}])
    check('retryIndexes',runs,[{...item,...patch}]);
}
console.log('Delivery and schedule parity checks:',count);
