'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const hub=path.resolve(__dirname,'../hub');
const {unzipSync}=require(require.resolve('fflate',{paths:[hub,path.join(hub,'node_modules/.office-editors')]}));
const id='share-test',marker='synthetic-no-export';
const output=['views/report.html','data/values.json','산출물/out.html'];
exports.fixture=dir=>{
  const cwd=path.join(dir,'내보내기 예제');
  const put=(name,value=marker)=>{
    const target=path.join(cwd,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,value,{flag:'wx'});
  };
  for(const name of ['.env','.env.local','.token','cert.pem','key.key','key.p12','secrets/x',
    '.git/config','node_modules/module/index.js','SHARE_README.md','data/.env','config.json','data/credentials.json','access.log'])put(name);
  put('app-runs.json',JSON.stringify({history:marker}));
  put('app.json',JSON.stringify({id,env:{PRIVATE:marker}}));
  put('main.py','print(42)');
  for(const name of output)put(name,name.endsWith('.json')?'{"result":42}':'한글 결과');
  return {id,cwd,name:'내보내기 앱',type:'report',actions:[],env:{PRIVATE:marker},secretRefs:[marker],
    settings:[{type:'secret',key:'PRIVATE',default:marker}],storeSource:{key:marker},
    session:{pinnedSessionId:marker},schedule:{enabled:true},
    outputs:{viewDir:'views',viewGlob:'*.html',dataDir:'data',dataGlob:'*.json'}};
};
exports.check=(bytes,include)=>{
  const files=unzipSync(bytes);
  const names=Object.keys(files).filter(k=>!k.endsWith('/'));
  const allowed=['main.py','app.json','SHARE_README.md',...(include?output:[])];
  a.ok(names.length===allowed.length&&allowed.every(n=>names.includes(id+'/'+n)),'ZIP file scope');
  const read=name=>Buffer.from(files[id+'/'+name]).toString('utf8');
  for(const name of allowed)a.ok(!read(name).includes(marker),'private export data');
  a.ok(read('main.py')==='print(42)'&&read('SHARE_README.md').trim().length>0);
  let app;
  try{app=JSON.parse(read('app.json'))}catch{throw Error('ZIP manifest JSON')}
  a.ok(app.id===id&&!app.cwd&&!app.storeSource&&!app.session?.pinnedSessionId);
  a.ok(!Object.keys(app.env||{}).length&&!app.secretRefs?.length&&!app.schedule?.enabled);
  if(include)a.ok(read(output[0])==='한글 결과'&&read(output[1])==='{"result":42}');
};
exports.local=async(dir,info,run)=>{
  const destDir=path.join(dir,'공유 ZIP');
  fs.mkdirSync(destDir);
  const old=path.join(destDir,info.fileName);
  fs.writeFileSync(old,'original',{flag:'wx'});
  const {job,bytes}=await run({destDir,includeOutputs:true});
  a.ok(fs.readFileSync(old,'utf8')==='original');
  a.ok(/^share-test-share-[\w-]+\.zip$/.test(job.fileName)&&job.fileName!==info.fileName);
  const file=path.join(destDir,job.fileName);
  a.ok(job.outputPath===file&&fs.readFileSync(file).equals(bytes));
  fs.writeFileSync(file,Buffer.alloc(bytes.length));
  return job.jobId;
};
