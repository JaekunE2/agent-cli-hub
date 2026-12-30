'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const expected=[{"ach-show-proj-terms":"1","ach-term-group":"1","ach-side-collapsed":"1","ach-side-branches":"1","ccd.dockCollapsed":"1","ccd.tuiKeysOpen":"1","ach.chatLiveScreen":"1","hub.side.allApps":"1","hub.side.appsFolded":"1","hub.side.allFavs":"1","ach-matrix-speed":"auto","ach-font":"mono","ach-term-tab":"split","ach-side-width":"292","ach.sidechat.width.v1":"480","ach.chatPvPct.v1":"29.5","ach.dockOrder.v1":"[\"chat\",\"term\"]","ach.dockSizes.v1":"{\"code\":500}"},{},{},{},{},{},{"ach.dockOpen.term.v1:compact":"[\"code\"]"}];
let index=0;
const mod={exports:{}};
process.dlopen(mod,path.resolve(process.argv[2]||'dist/native-target/release/hub_core.dll'));
const core=mod.exports;
const flags=['ach-show-proj-terms','ach-term-group','ach-side-collapsed','ach-side-branches','ccd.dockCollapsed',
  'ccd.tuiKeysOpen','ach.chatLiveScreen','hub.side.allApps','hub.side.appsFolded','hub.side.allFavs'];
const raw={'ach-matrix-speed':'auto','ach-font':'mono','ach-term-tab':'split','ach-side-width':292,
  'ach.sidechat.width.v1':'480','ach.chatPvPct.v1':29.5,'ach.dockOrder.v1':'["chat","term","chat"]',
  'ach.dockSizes.v1':'{"code":500,"chat":10001,"unknown":22}',extra:'</script>'};
for(const k of flags)raw[k]='1';
for(const v of [raw,null,[],{},'bad',{'ach.dockSizes.v1':'null','ach.dockOrder.v1':'["chat","x"]'},
  {'ach.dockSizes.v1':'[','ach-side-width':'381','ach-font':'</script>','ach.dockOpen.term.v1:compact':'["code"]'}])
  assert.deepEqual(JSON.parse(core.layoutClean(JSON.stringify(v))),expected[index++]);
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'layout-check-'));
try{
  fs.mkdirSync(path.join(dir,'data'));
  for(const layoutSavedAt of [1,0,-1,Number.MAX_SAFE_INTEGER+1,'yesterday']){
    fs.writeFileSync(path.join(dir,'data/ui-prefs.json'),JSON.stringify({layoutSavedAt,desktopLayout:raw}));
    assert.equal(core.layoutSeed(dir),Number.isSafeInteger(layoutSavedAt)?';window.HUB_LAYOUT='+JSON.stringify({at:layoutSavedAt,values:expected[0]}):'');
  }
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('Native layout settings match original validation and page seed');
