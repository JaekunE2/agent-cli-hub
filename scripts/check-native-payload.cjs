'use strict';
const fs=require('node:fs'),path=require('node:path');
const vendor=require('./browser-vendor.cjs');
function classify(file){
  if(/(^|\/)node_modules(\/|$)/i.test(file))return 'dependencies';
  if(/(^|\/)(node(?:\.exe)?|libnode\.dll)$|\.(node|jsc|asar|cjsbin)$/i.test(file))return 'runtime';
  if(vendor.allowed(file)||require('./package-extras.json').includes(file))return null;
  if(/\.[cm]?js$/i.test(file))return 'javascript';
  if(/\.map$/i.test(file))return 'maps';
  if(/\.(?:[cm]?jsx|[cm]?tsx?|jscript|jse|es6)$/i.test(file))return 'otherSources';
}
function audit(root,{beforeLauncher=false}={}){
  const counts={},sample=[];
  function flag(kind,file){
    counts[kind]=(counts[kind]||0)+1;
    if(sample.length<5)sample.push(file);
  }
  function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const f=path.join(dir,entry.name),name=path.relative(root,f).replaceAll('\\','/');
      if(entry.isSymbolicLink())flag('links',name);
      else if(entry.isDirectory()){
        if(classify(entry.name)==='dependencies')flag('dependencies',name);
        walk(f);
      }else if(!entry.isFile())flag('unknown',name);
      else{
        vendor.verify(f,name);
        const kind=classify(name);
        if(kind)flag(kind,name);
        else if(/\.(?:html?|xhtml|svg|hta)$/i.test(name)){
          if(/^hub\/(?:public|office|plugins|convert-kit)\/.+\.html$/.test(name)||/^ai-usage\/public\/index(?:\.en)?\.html$/.test(name))continue;
          const html=fs.readFileSync(f,'utf8');
          if(/<script\b|\son[a-z]+\s*=|javascript\s*:|\0/i.test(html))flag('activeMarkup',name);
        }
      }
    }
  }
  if(!fs.lstatSync(root).isDirectory())throw Error('Invalid payload directory');
  walk(root);
  if(!beforeLauncher&&!fs.lstatSync(path.join(root,'agent-cli-hub.exe')).isFile())throw Error('Missing launcher');
  return {counts,sample};
}
audit.requireClean=(root,options)=>{
  const report=audit(root,options);
  if(report.sample.length)throw Error('Unexpected runtime or scripts '+JSON.stringify(report));
};
module.exports=audit;
if(require.main===module){
  const report=audit(path.resolve(process.argv[2],'payload'));
  if(report.sample.length){
    console.error('Native payload review required',report);
    process.exitCode=1;
  }
}
