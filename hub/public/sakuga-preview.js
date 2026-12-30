// Loaded only in the sandboxed, disposable sample frame. No Hub data or commands.
(() => {
  const demo = document.currentScript.dataset.sample;
  const kind = demo === 'secondary' ? 'button' : demo;
  const fx = window.SakugaFX;
  Object.assign(fx.tune, { theme: 'Manga Ink', accent: '#676a73' });
  fx.applyTune();
  if (demo.startsWith('fx-')) {
    const key = demo.slice(3);
    const play = () => demoEffect(fx,key,innerWidth/2,innerHeight/2);
    const btn = document.createElement('button');
    btn.textContent = '다시 재생';
    btn.style.cssText='position:fixed;bottom:12px;border:2px solid var(--sk-ink);background:var(--sk-card);padding:8px 16px;border-radius:20px;cursor:pointer';
    btn.onclick = play;
    document.querySelector('main').append(btn);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(play);
    return;
  }
  function demoEffect(f,k,x,y){
 const puff=()=>f.puff(x,y,{size:24,n:10,vy:-52,spread:1.4,life:1})
 const slam=()=>f.groundSlamSmoke(x,y+38,{halfW:68,height:68,life:.92})
 if (['blast','blastInk','burst','inkBurst','starNova'].includes(k)) f.scatter(x,y+(k==='blast'?17:0),52)
 switch(k){
 case 'blast': slam();f.burst(x,y+17,{r:50});f.shards(x,y+24,{n:9,size:6,speed:135});break
 case 'blastInk': f.inkBurst(x,y,{r:74,doubleLayer:true});f.yutaponCubes(x,y,{n:10,speed:148,size:9,grav:200});break
 case 'blastCloud': puff();f.smokeRingWisp(x,y,{r:40});f.ring(x,y+16,{rx:80,ry:18});break
 case 'groundSlamSmoke':slam();break
 case 'smokePlume':f[k](x-52,y+36,{startR:18,len:104,headR:28});break
 case 'puff':puff();break
 case 'kutsunaBolt':case 'animeBolt':f[k](x-95,y+12,x+95,y-12);break
 case 'impactRays':f[k](x,y,{innerR:20,outerR:100});break
 case 'focusLines':f[k](x,y,{rx:42,ry:24,outer:135});break
 case 'liquidBurst':f[k](x,y+20,{halfW:66,topH:34});break
 case 'inkBurst':f[k](x,y,{r:82});break
 case 'smearTrail':f[k](x-50,y,60,38);break
 case 'slashWrap':f[k](x,y,88,44);break
 case 'afterimageDash':f[k](x-90,x+90,y);break
 case 'afterimageRoll':f[k](x,y,'08','09');break
 case 'beamJet':case 'zipTail':f[k](x,y+52,{height:115});break
 case 'itanoContrail':f[k](t=>[x-125+250*t,y+32*Math.sin(6.28*t)],{cardLabel:'VFX',cardW:72});break
 case 'kira':f[k](x,y,{r:32});break
 case 'sfx':f[k]('don',x,y,{size:88});break

 default:f[k](x,y)
 }
}
  const el = document.createElement('sakuga-' + kind);
  const attrs = {
    secondary: { variant: 'secondary' }, toggle: { label: document.documentElement.lang === 'en' ? 'Progress' : '진행 보고' },
    input: { label: '입력', placeholder: '입력해 보세요' }, slider: { value: 30, label: '강도' },
    segmented: { options: '대화,파일,도구' }, accordion: { heading: '실행 내역' },
    progress: { demo: '', label: '진행률' }, copy: { value: 'Sakuga VFX' },
    tooltip: { text: '도움말' }, composer: { placeholder: '테스트 메시지' },
    dialog: { heading: '미리보기를 닫을까요?' }, popover: { label: '메뉴' },
    'hold-button': { label: '길게 누르기', 'done-label': '완료' },
    stepper: { value: 4 }, select: { placeholder: '선택' }, dial: { value: .4 },
  };
  for (const [key, value] of Object.entries(attrs[demo] || {})) el.setAttribute(key, value);
  if (['select', 'tabs', 'radio'].includes(kind)) {
    for (const name of ['대화', '파일', '도구']) el.append(new Option(name, name));
  }
  el.append({button:'확인',secondary:'취소',checkbox:'선택',accordion:'도구 실행 완료'}[demo] || '');
  const stage = document.querySelector('main');
  if (kind === 'toast') {
    const btn = document.createElement('sakuga-button');
    btn.textContent = '알림 시험';
    btn.setAttribute('variant','secondary');
    btn.onclick = () => el.show('저장했습니다');
    stage.append(btn);
  }
  stage.append(el);
  if (demo === 'button') el.onclick = () => el.done();
  if (kind === 'dialog' && !el.shadowRoot.querySelector('button')) el.open();
  const fit = () => {
    const width = el.offsetWidth || 320;
    stage.style.zoom = Math.min(.9, (innerWidth - 32) / Math.max(320, width));
  };
  addEventListener('resize', fit);
  fit();
})();
