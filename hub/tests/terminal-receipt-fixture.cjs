'use strict';
// The real server decides acceptance. Inject transport faults at fetch, after dispatch,
// so a pending/lost response cannot cause the harness to repeat a PTY write.
module.exports=async function receipts(page,paths,handle){
  await page.route(url=>paths.includes(url.pathname),async route=>{
    const request=route.request(),url=new URL(request.url());
    const body=request.method()==='POST'?request.postDataJSON():Object.fromEntries(url.searchParams);
    const native=async()=>{
      const response=await route.fetch();
      return {status:response.status(),payload:await response.json()};
    };
    const reply=await handle(body,url.pathname,request.method(),native);
    await route.fulfill({status:200,json:reply,headers:{'x-test-receipt':'1'}});
  });
  await page.evaluate(()=>{
    const fetch=window.fetch;
    window.fetch=async (...args)=>{
      const r=await fetch(...args);
      if(!r.headers.has('x-test-receipt'))return r;
      const {status=200,payload,fault}=await r.json();
      if(fault==='reset')throw new TypeError('Failed to fetch');
      if(fault==='stall'){
        const signal=args[1].signal;
        return new Promise((_,reject)=>{
          if(signal?.aborted)return reject(signal.reason);
          signal?.addEventListener('abort',()=>reject(signal.reason),{once:true});
        });
      }
      return new Response(fault==='partial'?'{"ok":':JSON.stringify(payload),{
        status,headers:{'content-type':'application/json'}
      });
    };
  });
};
