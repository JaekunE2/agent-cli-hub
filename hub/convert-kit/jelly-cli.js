const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require('playwright');
const {jelly}=require('./catalog');
const steps=require('./jelly-steps');

module.exports=async function execute(root,[id,...paths],options){
  const tool=jelly(root).find(t=>t.id===id);
  if(!tool)throw Error('ccd convert catalog jelly [search]');
  const raw=options.steps==='-'?require('node:fs').readFileSync(0,'utf8'):options.steps||'[]';
  const actions=JSON.parse(raw.replace(/^\uFEFF/,''));
  if(options.input&&!/^\d+$/.test(options.input))throw Error('--input 파일 입력 번호를 확인하세요.');
  if(paths.length>Math.min(40,tool.accepts?.maxFiles??40))throw Error('입력 파일이 너무 많습니다.');
  let total=0;
  for(const name of paths){
    const st=await fs.stat(name);
    if(!st.isFile()||(total+=st.size)>33554432)throw Error('일반 파일 합계 32MB 이하');
  }
  const {createStaticServer}=await import(pathToFileURL(path.join(root,'jelly/scripts/serve.mjs')));
  const server=createStaticServer({dir:path.join(root,'jelly/out')});
  await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    const page=await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(15000);
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/'+id+'/',{waitUntil:'networkidle'});
    const host=page.locator('main section[data-tool]').first();
    await host.waitFor();
    if(paths.length){
      const pick=host.locator('input[type=file]').nth(Number(options.input||0));
      await pick.waitFor({state:'attached'});
      if(paths.length>1&&!await pick.evaluate(el=>el.multiple))throw Error('이 입력은 파일 1개만 지원합니다.');
      await pick.setInputFiles(paths);
    }
    const inputs=await host.locator('input[type=file]').evaluateAll(els=>els.map(e=>({accept:e.accept,multiple:e.multiple})));
    return {id,inputs,...await steps(page,host,actions,options.out)};
  }finally{
    try{await browser?.close()}finally{server.close()}
  }
};
