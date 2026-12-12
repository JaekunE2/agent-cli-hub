'use strict';

// Test values stay in the current Hub process. A report is never an executable recipe on disk.
module.exports=function replay(now=Date.now) {
  const cache=new Map(), ttl=30*60*1000;
  function drop(id) {
    clearTimeout(cache.get(id)?.timer);
    cache.delete(id);
  }
  function save(run) {
    drop(run.id);
    if(!run.recipe || run.assisted || run.rules?.size || run.scope.candidate)return;
    const timer=setTimeout(()=>drop(run.id),ttl);
    timer.unref();
    if(cache.size>=64)drop(cache.keys().next().value);
    cache.set(run.id,{key:run.key,until:now()+ttl,timer,entry:run.site.entry,
      dynamic:!!run.site.dynamic,actions:run.recipe.actions.slice(),expected:run.recipe.expected});
  }
  function find(key,id) {
    const recipe=cache.get(id);
    if(recipe?.key===key && recipe.until>now())return recipe;
  }
  function read(key,id,dynamic) {
    const recipe=find(key,id);
    if(!recipe)throw Error('재검증 기록이 만료되었거나 작업 폴더가 바뀌었습니다.');
    if(recipe.dynamic && dynamic!==true)throw Error('Node 앱 재실행을 확인하세요. CLI에서는 --node-app을 지정하세요.');
    return {actions:recipe.actions.slice(),expected:recipe.expected,entry:recipe.entry,dynamic:recipe.dynamic};
  }
  return {save,read,available:(key,id)=>!!find(key,id)};
};
