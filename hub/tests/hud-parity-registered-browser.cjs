'use strict';
const assert=require('node:assert/strict');

require('./hud-parity-registered.cjs')(async fixture=>{
  const {open,apk,requests,events}=fixture;
  const results=[];
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    const codes=await p.evaluate(async()=>{
      const base=hubWebAppBase('hud-studio')+'/';
      const brief=await fetch(base+'hub-brief',{method:'POST',headers:{'x-signal':'1','x-studio':'1','x-custom':'local','authorization':'Bearer fixture'}});
      const file=await fetch(base+'signal-hud-android.apk');
      const channel=await fetch(hubWebAppBase('signal-hud')+'/channel',{method:'POST',
        headers:{'x-signal':'1','content-type':'application/json'},body:JSON.stringify({op:'home',client:'a'.repeat(32)})});
      const room=channel.ok?await channel.json():{};
      return {disposition:file.headers.get('content-disposition'),guard:file.headers.get('x-content-type-options'),brief:brief.status,channel:channel.status,apk:file.status,type:file.headers.get('content-type')?.split(';')[0],
        downloadMatches:file.ok&&file.headers.get('content-type')?.startsWith('application/vnd.android.package-archive')
          ? Array.from(new Uint8Array(await file.arrayBuffer())) : [],
        counts:brief.ok?(await brief.json()).counts:null,room:room.state,exposed:'messages' in room};
    });
    results.push(codes);
    console.log('HUD registered',width,codes.brief,codes.channel,codes.apk,codes.type);
    await p.close();
  }
  for(const result of results)assert.deepEqual(result,{brief:200,channel:200,apk:200,
    disposition:'attachment; filename="signal-hud-android.apk"',guard:'nosniff',exposed:false,
    type:'application/vnd.android.package-archive',downloadMatches:[...apk],
    counts:{wait:1,review:1,reply:0,busy:0},room:'idle'});
  assert.deepEqual(events,['home','home']);
  assert.deepEqual(requests,Array(2).fill(['/hub-brief','/signal-hud-android.apk','/channel']).flat());
  await require('./hud-parity-protection.cjs')(fixture);
}).then(()=>require('./phase-fixture.cjs')(dir=>{
  const webApps=[{id:'hud-studio',url:'https://hud.invalid/'},{id:'signal-hud',url:'http://localhost:7777/'}];
  require('node:fs').writeFileSync(dir+'/config.json',JSON.stringify({webApps}));
},async({post,server})=>{
  const h={'x-signal':'1','x-studio':'1'};
  assert.equal((await post('webapps/signal-hud/view/channel',{op:'home',client:'a'.repeat(32)},h)).status,404);
  assert.equal((await post('webapps/hud-studio/view/hub-brief',Buffer.alloc(0),h)).status,404);
  assert.equal((await server.api('webapps/hud-studio/view/signal-hud-android.apk')).status,404);
  console.log('PASS unregistered HUD endpoints and disallowed hosts');
})).catch(e=>{console.error(e.message.split('?')[0].slice(0,750));process.exitCode=1});
