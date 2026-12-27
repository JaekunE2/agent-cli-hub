'use strict';
const {Worker}=require('node:worker_threads');

// While the primary index warms up, share one fallback scan across clients.
// Never expose the internal path used for the transcript lookup cache.
module.exports=function loader(dir,remember){
  let pending;
  return async function recent(limit){
    if (!dir || !limit)return [];
    if(pending && pending.limit<limit)await pending.promise;
    if(!pending || pending.limit<limit){
      const promise=new Promise((resolve,reject)=>{
        const worker=new Worker(require.resolve('./recent-fallback'),{
          workerData:{dir,limit},execArgv:[]
        });
        worker.once('message',rows=>resolve(rows.map(({p,...row})=>{
          remember(row.sessionId,p);
          return row;
        })));
        worker.once('error',reject);
        worker.once('exit',()=>reject(Error('최근 대화 조회가 중단되었습니다.')));
      }).finally(()=>{if(pending?.promise===promise)pending=null;});
      pending={promise,limit};
    }
    const scan=pending;
    return (await scan.promise).slice(0,limit).map(row=>({...row}));
  };
};
