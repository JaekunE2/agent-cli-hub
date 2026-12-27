'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
let running;
async function start(root,port){
  const {createStaticServer}=await import(pathToFileURL(path.join(root,'jelly/scripts/serve.mjs')));
  const origins=['http://127.0.0.1:'+port,'http://localhost:'+port];
  const bridge=`<script>
    addEventListener('load',()=>{
      if(parent===window)return;
      const origins=${JSON.stringify(origins)};
      onmessage=e=>{
        if(e.source!==parent||!origins.includes(e.origin)||!(e.data instanceof File))return;
        onmessage=null;
        const dataTransfer=new DataTransfer();
        dataTransfer.items.add(e.data);
        document.body.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
      };
      setTimeout(()=>parent.postMessage('kit-ready','*'),700);
    });
  </script>`;
  const server=createStaticServer({dir:path.join(root,'jelly/out'),rewrite:(url,read)=>{
    if(url==='/')return read().toString().replace('</body>',bridge+'</body>');
  }});
  const serve=server.listeners('request')[0];
  server.off('request',serve);
  server.on('request',(req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+server.address().port){res.writeHead(403);return res.end()}
    const write=res.writeHead;
    res.writeHead=function(status,headers){
      const h={...headers};
      delete h['X-Frame-Options'];
      const csp='Content-Security-Policy';
      if(h[csp])h[csp]=h[csp].replace("frame-ancestors 'none'",'frame-ancestors '+origins.join(' '));
      return write.call(this,status,h);
    };
    serve(req,res);
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  server.unref();
  return 'http://127.0.0.1:'+server.address().port;
}
module.exports=(root,port)=>running??=start(root,port).catch(e=>{running=null;throw e});
