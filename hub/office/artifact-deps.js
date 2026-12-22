// Hub installations can keep editor packages in a separate dependency tree.
if(typeof window==='undefined'&&module.paths)module.paths.push(__dirname+'/../node_modules/.office-editors/node_modules');
exports.pdf=require('pdf-lib');
exports.zip=require('fflate');
