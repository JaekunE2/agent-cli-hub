'use strict';
const path=require('node:path').posix;

exports.serverModule=(file,src)=>{
  if(file==='hub/i18n.js')return false;
  if(/^hub\/(adapters\/)?[^/]+\.js$/.test(file))return true;
  if(!/^hub\/(plugins\/[^/]+|convert-kit)\/[^/]+\.js$/.test(file))return false;
  // Playwright transfers these functions as source to a browser.
  if(/\/jelly-(cli|steps)\.js$/.test(file))return false;
  return /\bmodule\.exports\s*=/.test(src);
};

exports.wrap=(file,src,factories)=>{
  const id=factories.length;
  const hook=src.match(/^if \([^\n]*require\('\.\/i18n'\)\.takeOver\(module\)\) return;/m)?.[0]||'';
  const rel=path.relative(path.dirname(file),'hub/hub-core.js');
  const core=rel.startsWith('.')?rel:'./'+rel;
  // Keep dynamic import resolution in the original Node module.
  const loader=/\bimport\s*\(/.test(src)?',s=>import(s)':'';
  const body=src.replace(/^\uFEFF?#!.*\r?\n/,'').replace(/\bimport\s*\(/g,'__hubImport(');
  factories.push('function(exports,require,module,__filename,__dirname,__hubImport){\n'+body+'\n}');
  return hook+"require('"+core+"')["+id+"].call(exports,exports,require,module,__filename,__dirname"+loader+");";
};
