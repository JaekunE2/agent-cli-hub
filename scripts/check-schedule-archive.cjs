'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const legacy=require('../hub/schedule-app-archive');
module.exports=({archive})=>{
  test('JS and native archives interoperate, reject hard links and purge only one registration',t=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-native-archive-'));
    t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
    const file=path.join(cwd,'보고서.HTML'),dir=path.join(cwd,'results');
    fs.writeFileSync(file,'saved');
    const {size,mtimeMs}=fs.statSync(file);
    const input={path:file,size,mtimeMs},nodes=[];
    for(const [writer,reader,id] of [[legacy,archive,'one'],[archive,legacy,'two']]){
      const app={id,cwd,createdAt:'2026-01-01'};
      const run={id,runId:id,actionId:'report',targetSnapshot:{actionId:'report'}};
      const ref=run.appOutput=writer.capture(dir,app,run,input,'view',file);
      assert.equal(typeof ref.archive,'object');
      const result=reader.lookup(dir,app,run);
      assert.equal(result.status,'archived');
      assert.ok(reader.intact(result.file,ref));
      assert.equal(writer.appKey(app),reader.appKey(app));
      nodes.push({app,ref,file:result.file});
    }
    const link=path.join(cwd,'hard');
    fs.linkSync(nodes[0].file,link);
    assert.equal(archive.intact(nodes[0].file,nodes[0].ref),false);
    fs.unlinkSync(link);
    archive.prune(dir,null,archive.appKey(nodes[0].app));
    assert.ok(!fs.existsSync(nodes[0].file));
    assert.equal(fs.readFileSync(nodes[1].file,'utf8'),'saved');
    fs.linkSync(file,link);
    assert.equal(archive.capture(dir,nodes[0].app,{runId:'x'},input,'view',file).archive,'failed');
  });
};
