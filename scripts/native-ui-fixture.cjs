'use strict';
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve('hub');
const names=fs.readFileSync('scripts/native-core/src/bin/hub-server/web/routes.txt','utf8').trim().split(/\r?\n/);
const routes=Object.fromEntries(names.map(n=>['/'+n,'public/'+n]));
routes['/']='public/index.html';
for(const key of ['app.js','calendar.js','icon.svg','manifest.json','sw.js'])routes['/'+key]='public/'+key;
const mobile=require('../hub/plugins/mobile-web/plugin.json');
const plugins=new Map(mobile.scripts.map(file=>{
  const rel='plugins/mobile-web/'+file;
  routes['/'+rel]=rel;
  return ['/'+rel,path.join(root,rel)];
}));
module.exports=(dir,seed=true)=>{
  for(const [name,src] of Object.entries(require('./browser-vendor.json'))){
    const dest=path.join(dir,'vendor',name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,'node_modules',src),dest);
  }
  for(const file of [...Object.values(routes),'plugins/mobile-web/sw.js','plugins/mobile-web/push-worker.js']){
    const dest=path.join(dir,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,file),dest);
  }
  fs.mkdirSync(path.join(dir,'data'));
  if(!seed){
    fs.mkdirSync(path.join(dir,'i18n'));
    fs.copyFileSync(path.join(root,'i18n/en.json'),path.join(dir,'i18n/en.json'));
  }
  if(seed)fs.writeFileSync(path.join(dir,'data/ui-prefs.json'),JSON.stringify({
    layoutSavedAt:11,desktopLayout:{'ach-side-width':'300','ach-font':'</script>'}
  }));
  return {routes};
};
