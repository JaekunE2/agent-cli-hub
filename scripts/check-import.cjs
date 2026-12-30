'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {hub,transfer}=require('./native-import-fixture.cjs');
// Check the native import with the independent source reader, never an installed script.
const load=require('node:module').createRequire(path.resolve(__dirname,'../hub/server.js'));
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-import-'));
const src=path.join(dir,'기존'),dest=path.join(dir,'새 설치본');
const write=(f,v)=>fs.writeFileSync(path.join(src,f),JSON.stringify(v));
const read=f=>JSON.parse(fs.readFileSync(path.join(dest,f)));
try{
  fs.mkdirSync(path.join(src,'data'),{recursive:true});
  fs.mkdirSync(dest);
  assert.throws(()=>transfer(src,dest),{code:'EMPTY'});
  write('data/projects.json',{projects:[{id:'p1',name:'한글',cwd:src,autopilot:true,account:'omit',
    versions:[{number:'1.0.0',goal:'first'}],
    tasks:[{id:'a',title:'완료',stage:'done',writePaths:[]},{id:'b',title:'구현',stage:'doing',
      after:['a'],termId:'1',checks:['test'],version:'1.0.0',writePaths:['src/x.js']}]}]});
  write('session-groups.json',{groups:[{id:'g1',name:'그룹',notes:'omit'}],
    assignments:{'sid:abcd':'g1','term:1':'g1'},groupOrders:{g1:['term:1','sid:abcd']}});
  write('favorites.json',{});
  assert.throws(()=>transfer(src,dest),process.argv[2]?{code:'INVALID'}:TypeError);
  assert.deepEqual(fs.readdirSync(dest),[]);
  write('favorites.json',['term:1','sid:abcd']);
  write('schedules.json',[{enabled:true}]);
  write('data/ui-prefs.json',{theme:'neural',style:'sakuga',neuralMode:'particle',motion:'soft',
    vfx:'subtle',matrixRain:'still',secret:'omit',desktopLayout:{'ach-side-width':'332',
      'ach.dockOrder.v1':'["chat","term"]','ach-font':'mono','ach.chatPvPct.v1':'999',other:'omit'}});
  fs.mkdirSync(path.join(dest,'data'));
  const existing=path.join(dest,'data/ui-prefs.json');
  fs.writeFileSync(existing,'{}');
  assert.throws(()=>transfer(src,dest),{code:'USED'});
  fs.unlinkSync(existing);
  transfer(src,dest);
  const ui=read('data/ui-prefs.json');
  assert.deepEqual(ui.desktopLayout,{'ach-side-width':'332','ach.dockOrder.v1':'["chat","term"]','ach-font':'mono'});
  assert.deepEqual([ui.theme,ui.style,ui.neuralMode,ui.motion,ui.vfx,ui.matrixRain,ui.secret],
    ['neural','sakuga','particle','soft','subtle','still',undefined]);
  assert.ok(ui.layoutSavedAt>0);
  const p=load('./projects')(path.join(dest,'data/projects.json')).getProject('p1');
  assert.equal(p.name,'한글');
  assert.ok(p.pausedAt&&!p.autopilot&&!p.account);
  assert.deepEqual(p.tasks.map(t=>t.stage),['done','planned']);
  assert.deepEqual(p.tasks[1].after,['a']);
  assert.ok(!p.tasks[1].termId);
  assert.deepEqual(p.tasks.map(t=>t.writePaths),[[],['src/x.js']]);
  assert.deepEqual(p.tasks[1].checks,['test']);
  assert.equal(p.tasks[1].version,'1.0.0');
  assert.equal(p.versions[0].goal,'first');
  assert.deepEqual(read('config.json'),{resumeFavorites:false});
  assert.deepEqual(read('favorites.json'),['sid:abcd']);
  const groups=read('session-groups.json');
  assert.deepEqual(groups.assignments,{'sid:abcd':'g1'});
  assert.deepEqual(groups.groupOrders.g1,['sid:abcd']);
  assert.ok(!groups.groups[0].notes);
  assert.ok(!fs.existsSync(path.join(dest,'schedules.json')));
  assert.throws(()=>transfer(src,dest),{code:'USED'});
  assert.equal(JSON.parse(fs.readFileSync(path.join(src,'data/projects.json'))).projects[0].tasks[1].stage,'doing');
  console.log('Import checks passed');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
