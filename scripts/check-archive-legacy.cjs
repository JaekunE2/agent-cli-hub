'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({read,source,row,store,dir})=>{
  fs.writeFileSync(source,'legacy');
  const {size,mtimeMs}=fs.statSync(source);
  row.appOutput={path:source,size,mtimeMs};
  store();
  assert.equal(await (await read()).text(),'legacy');
  delete row.appOutput;
  store();
  const record={runId:row.id,actionId:'report',status:'ok',outputView:path.basename(source),
    startedAt:new Date(mtimeMs-1000),finishedAt:new Date(mtimeMs+1000)};
  const save=changes=>fs.writeFileSync(path.join(dir,'app-runs.json'),JSON.stringify({demo:[{...record,...changes}]}));
  save({});
  assert.equal(await (await read()).text(),'legacy');
  assert.equal((await read({'x-hub-relay-internal':'1'})).status,403);
  for(const change of [{actionId:'other'},{runId:'other'},{finishedAt:new Date(mtimeMs-10)},
    {startedAt:new Date(mtimeMs+10)},{outputView:'../views/'+record.outputView}]){
    save(change);
    assert.equal((await read()).status,404,JSON.stringify(change));
  }
  console.log('PASS legacy schedule output including action, timestamp and path validation');
};
