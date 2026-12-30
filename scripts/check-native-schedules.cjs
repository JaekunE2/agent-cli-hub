'use strict';
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const m={exports:{}};
process.dlopen(m,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
if(typeof m.exports.scheduleFields!=='function')throw Error('Rebuild the native scheduler before testing');
if(JSON.parse(m.exports.scheduleDecision('delivery','{"cancel":true}')).result!=='REPLACED')
  throw Error('Rebuild the native scheduler with session delivery support');
const cache=new Map();
const retired=require('./schedule-bindings.cjs').removed;
function run(file){
  if(cache.has(file))return cache.get(file).exports;
  const mod={exports:{}},absolute=path.resolve(file);
  cache.set(file,mod);
  const req=createRequire(absolute);
  function load(id){
    if(id==='../runtime/hub-native.node')return m.exports;
    if(!id.startsWith('.'))return req(id);
    const name=path.relative(process.cwd(),req.resolve(id)).replaceAll('\\','/');
    if(['hub/tests/schedule-app-fixture.js','hub/apps.js'].includes(name))return run(name);
    if(name==='hub/schedule-term-runner.js'||name==='hub/tests/schedule-link-fixture.cjs'||name==='hub/schedules.js'||name==='hub/routes-schedules.js'||
       name==='hub/schedule-worker.js'||name==='hub/artifact-reviews.js'||name==='hub/schedule-fields.js'||(name.startsWith('hub/schedule-api-')&&!retired.includes(name.slice(4))))return run(name);
    if(retired.includes(name.slice(4))){
      if(!file.startsWith('hub/tests/'))throw Error('Legacy dependency: '+name);
      if(name==='hub/schedule-app-storage.js'||name==='hub/schedule-app-archive.js')return run('hub/schedule-fields.js').archive;
      if(name==='hub/schedule-sources.js')return run('hub/schedule-fields.js').sources;
      if(name==='hub/schedule-account.js')return run('hub/schedule-fields.js').account;
      return run('hub/schedule-fields.js');
    }
    return req(id);
  }
  const src=require('./native-bindings.cjs')(file,fs.readFileSync(file,'utf8'));
  require('node:vm').compileFunction(src,['require','module','__dirname','__filename'],{filename:absolute})
    (load,mod,path.dirname(absolute),absolute);
  return mod.exports;
}
require('./check-schedule-archive.cjs')(run('hub/schedule-fields.js'));
require('./check-schedule-output.cjs')(run('hub/schedule-fields.js'));
require('./check-schedule-feeds.cjs')(run('hub/schedule-fields.js'));
require('./check-native-chat.cjs')(run('hub/schedule-fields.js'));
require('./check-schedule-session.cjs')(run('hub/schedule-fields.js'));
require('./check-schedule-fields.cjs')(run('hub/schedule-fields.js'));
require('./check-schedule-storage.cjs')(run('hub/schedule-fields.js'));
for(const name of ['execution-safety','http-boundaries','schedules','schedules-api','schedule-links','schedule-link-backlog','schedule-batches',
  'schedule-retry','schedule-retry-api','schedule-recovery','schedule-account','schedule-context','schedule-term-runner','schedule-app-command','schedule-app-failure','schedule-app-archive','schedule-app-storage']){
  run('hub/tests/'+name+'.test.js');
}
