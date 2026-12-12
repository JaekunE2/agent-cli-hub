'use strict';
// Runs in its own process. Only explicitly selected, trusted worktree code is loaded.
const http = require('node:http');
const { pathToFileURL } = require('node:url');

if (require.main===module && process.send) {
  process.once('disconnect',()=>process.exit(0));
  process.once('message',async ({entry,secret})=>{
    try {
      let app;
      const server=http.createServer(async(req,res)=>{
        if(!app || req.headers['x-preview']!==secret) return res.writeHead(404).end();
        delete req.headers['x-preview'];
        try { await app(req,res); }
        catch(error) {
          const name=/^(Type|Reference|Range|Syntax|URI|Eval)Error$/.test(error?.name)?error.name:'Error';
          const stack=String(error?.stack||'').replaceAll('\\','/').split('\n').slice(1);
          const where=stack.map(line=>line.split(entry.replaceAll('\\','/')).at(1)?.match(/^:\d+:\d+/)?.[0]).find(Boolean);
          if(!res.headersSent) res.writeHead(500,{'x-hub-preview-error':name+(where||'')});
          res.end();
        }
      });
      await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
      process.env.PORT=String(server.address().port);
      app=(await import(pathToFileURL(entry).href)).default;
      if(typeof app!=='function') throw Error();
      process.send({port:server.address().port});
    } catch(error) {
      const reason=['MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND'].includes(error?.code)?'module':
        error?.name==='SyntaxError'?'syntax':'unknown';
      if(process.connected)process.send({failed:true,reason});
    }
  });
}
