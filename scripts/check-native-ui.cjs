'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const start=require('./native-server-fixture.cjs');
async function run(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-ui-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx',mode:0o600});
  const {routes}=require('./native-ui-fixture.cjs')(dir);
  const {port,stop,api}=await start(dir,key);
  try{
    const base='http://127.0.0.1:'+port;
    assert.equal((await fetch(base)).status,401);
    const css=path.join(dir,'public/styles.css');
    fs.renameSync(css,css+'.bak');
    assert.equal((await fetch(base+'/?t='+key)).status,503);
    fs.renameSync(css+'.bak',css);
    const ticket=await api('auth/launch',{method:'POST'});
    assert.equal(ticket.status,200);
    const link=base+'/?launch='+(await ticket.json()).launch;
    const landing=await fetch(link,{redirect:'manual'});
    assert.equal(landing.status,303);
    assert.equal(landing.headers.get('location'),'/');
    assert.equal((await fetch(link,{redirect:'manual'})).status,401);
    const started=performance.now();
    const r=await fetch(base+'/?t='+key);
    const first=performance.now()-started;
    assert.equal(r.status,200);
    assert.equal(r.headers.get('cache-control'),'no-store');
    const cookie=r.headers.get('set-cookie').split(';')[0];
    const get=(u,headers={})=>fetch(base+u,{headers:{cookie,...headers}});
    const html=await r.text();
    assert(!html.includes(key));
    assert(html.includes('window.HUB_LAYOUT={"at":11,"values":{"ach-side-width":"300"}}'));
    const retry=await (await get('/?hubRetry=1')).text();
    const revision=retry.match(/\/app\.js\?v=([0-9a-f]{16})"/)?.[1];
    assert(revision);
    assert(retry.includes('/app.js?v='+revision));
    const tags=[...html.matchAll(/(?:src|href)="(\/hub-bundle-[^"]+)"/g)].map(m=>m[1]);
    assert(tags.length>1&&tags.length<16&&tags.every(tag=>tag.endsWith(revision)));
    assert.equal((html.match(/name="hub-view"/g)||[]).length,8);
    assert(!html.includes('src="/app.js?v='));
    const direct=await get(tags[0],{'accept-encoding':'identity'});
    const gz=await get(tags[0],{'accept-encoding':'gzip'});
    assert.equal(gz.headers.get('content-encoding'),'gzip');
    assert.notEqual(direct.headers.get('etag'),gz.headers.get('etag'));
    assert.deepEqual(await gz.arrayBuffer(),await direct.arrayBuffer());
    assert.equal((await get(tags[0],{'if-none-match':gz.headers.get('etag'),'accept-encoding':'gzip'})).status,304);
    assert.equal((await get(tags[0].replace(revision,'unknown'))).status,404);
    assert.equal((await (await api('overview')).json()).uiRevision,revision);
    const warmed=performance.now();
    assert.equal(await (await get('/')).text(),html);
    console.log('HTML cold/warm (ms)',first.toFixed(1),(performance.now()-warmed).toFixed(1));
    for(const url of Object.keys(routes)){
      if(url==='/')continue;
      const asset=await get(url+'?v='+revision);
      assert.equal(asset.status,200,url);
      const original=fs.readFileSync('hub/'+routes[url]);
      const received=Buffer.from(await asset.arrayBuffer());
      if(url==='/sakuga-core.js'){
        const toggle=received.toString();
        const encoded=original.toString().match(/const SHEET = 'data:image\/webp;base64,([^']+)'/)[1];
        const id=toggle.match(/hub-toggle\.webp\?h=([a-f0-9]+)/)[1];
        const image=await get('/hub-toggle.webp?h='+id);
        assert.equal(image.headers.get('content-type'),'image/webp');
        const data=Buffer.from(await image.arrayBuffer());
        assert(Buffer.from(encoded,'base64').equals(data));
        assert.equal(require('node:crypto').createHash('sha256').update(data).digest('hex').slice(0,24),id);
        assert.equal((await get('/hub-toggle.webp?h=stale')).status,404);
      }else assert(original.equals(received),url);
      const cached=await get(url,{'if-none-match':'W/'+asset.headers.get('etag')});
      assert.equal(cached.status,304,url);
    }
    for(const u of ['/.token','/server.js','/public/app.js','/data/ui-prefs.json','/fonts%2F..%2F.token'])
      assert.equal((await get(u)).status,404,u);
    await require('./native-ui-refresh.cjs')({base,key,dir,get,revision,html,tags});
    console.log('Native local page, revision, authenticated assets and ETags passed:',Object.keys(routes).length-1);
  }finally{
    await stop(true);
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
