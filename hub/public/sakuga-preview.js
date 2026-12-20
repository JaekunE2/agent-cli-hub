// Loaded only in the sandboxed, disposable sample frame. No Hub data or commands.
(() => {
  const demo = document.currentScript.dataset.sample;
  const kind = demo === 'secondary' ? 'button' : demo;
  const fx = window.SakugaFX;
  Object.assign(fx.tune, { theme: 'Manga Ink', accent: '#676a73' });
  fx.applyTune();
  const el = document.createElement('sakuga-' + kind);
  const attrs = {
    secondary: { variant: 'secondary' }, toggle: { label: 'SMART' },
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
