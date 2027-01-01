'use strict';
module.exports=async({p,post,submit,read,model,before,a})=>{
  // Force the Rust writer's stale-version guard, preserving its real status and error.
  const rejected=[];
  await p.exposeFunction('staleHarness',async body=>{
    const r=await post('projects/harness',{...body,updatedAt:0});
    const error=await r.json();
    rejected.push([r.status,error.error]);
    return {status:r.status,error};
  });
  await p.evaluate(()=>{
    const fetch=window.fetch;
    window.fetch=async(url,options)=>{
      if(options?.method!=='POST'||new URL(url,location.href).pathname!=='/api/projects/harness')return fetch(url,options);
      const {error,status}=await window.staleHarness(JSON.parse(options.body));
      return Response.json(error,{status});
    };
    window.restoreHarness=()=>{window.fetch=fetch;delete window.restoreHarness};
  });
  try{
    for(const reset of [false,true]){
      await submit(reset);
      await p.waitForFunction(()=>document.querySelector('#hrSaveError')?.textContent&&!document.querySelector('#hrSaveBtn').disabled);
      const [status,error]=rejected.at(-1);
      a.equal(status,409);
      a.equal(await p.locator('#hrSaveError').innerText(),error);
      a.ok(await model.isVisible());
      a.equal(await model.inputValue(),'edited-model');
      a.deepEqual(await read(),before);
      a.equal(await p.getByText(/Role · 에이전트 하네스를 (저장했습니다|기본값으로 복원했습니다)/).count(),0);
    }
    a.equal(rejected.length,2);
  }finally{await p.evaluate(()=>window.restoreHarness())}
};
