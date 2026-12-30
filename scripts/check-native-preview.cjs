'use strict';
if(process.argv.includes('--scope-only')){
  require('./native-preview-scope.cjs')().catch(e=>{console.error(e);process.exitCode=1});
}else require('./native-preview-browser.cjs');
