'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=dir=>{
  fs.mkdirSync(dir+'/public');
  const html='<html><head><link href="/styles.css"></head><body><script src="/app.js"></script><!--plugins--></body></html>';
  fs.writeFileSync(dir+'/public/index.html',html);
  fs.writeFileSync(dir+'/public/app.js','// synthetic test');
  fs.writeFileSync(dir+'/public/styles.css','body{}');
  for(const file of ['drives/ui.js','drives/drive.js','requests/ui.js','web-apps/frame.js','web-apps/ui.js','call-digest/ui.js']){
    const dest=path.join(dir,'plugins',file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join('hub/plugins',file),dest);
  }
  fs.writeFileSync(dir+'/plugins/drives/server.js','// internal-only');
};
