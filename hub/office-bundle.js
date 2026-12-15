'use strict';
let pending;
module.exports = async function officeBundle(req,res) {
  if (!pending) pending = require('esbuild').build({
    absWorkingDir:__dirname, entryPoints:['office/editor.js'], write:false, bundle:true,
    minify:true, outdir:'office-dist', define:{'process.env.NODE_ENV':'"production"'},
    loader:{'.svg':'dataurl','.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl'},
    legalComments:'inline', logLevel:'silent'
  }).then(result=>result.outputFiles.find(f=>f.path.endsWith('.js')).contents)
    .catch(error=>{pending=null;throw error;});
  try {
    const js=await pending;
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, max-age=3600'});
    res.end(js);
  } catch {
    res.writeHead(503);res.end();
  }
};
