'use strict';

function mountPreviewActions(host, send) {
  host.innerHTML = `<div class="review-controls">
    <label><input data-live type="checkbox"> 실시간</label>
    <span class="ums" data-count></span><button class="btn-sm" data-frame>화면 갱신</button></div>
    <form data-fill><input type="text" placeholder="클릭한 입력칸에 넣을 테스트 값" aria-label="테스트 입력"><button class="btn-sm">입력</button></form>
    <form data-check><input type="text" required maxlength="200" placeholder="마지막에 보여야 할 문구" aria-label="기대 문구"><button class="btn-sm primary">PC·모바일에서 재생</button></form>
    <details><summary>요소 스타일 편집</summary>
      <div class="review-controls">
        <label><input data-pick type="checkbox"> 클릭으로 요소 선택</label>
        <span role="status" data-selection-count></span>
        <button class="btn-sm" data-clear-selection>선택 초기화</button>
      </div>
      <p class="ums">여러 요소를 클릭하세요. 다시 클릭하면 선택이 해제됩니다.</p>
      <div data-selection style="max-height:12em;overflow:auto"></div>
      <label data-output hidden>저장 위치 <select data-sheet></select></label>
      <p class="ums" data-no-source hidden>직접 저장할 수 있는 CSS 원본이 없습니다. 미리 적용한 뒤 채팅에 수정 요청을 추가하세요.</p>
      <form data-style>
        <select aria-label="편집 속성"><option value="color">글자색</option><option value="background-color">배경색</option>
          <option value="padding">안쪽 여백</option><option value="margin">바깥 여백</option>
          <option value="font-size">글자 크기</option><option value="gap">간격</option><option value="border-radius">모서리</option></select>
        <input type="color" aria-label="색상"><input type="number" aria-label="크기(px)" min="0" max="999" value="12" hidden>
        <button class="btn-sm">미리 적용</button><span class="ums" data-pending></span>
        <button type="button" class="btn-sm" data-save>HTML에 반영</button>
        <button type="button" class="btn-sm" data-style-draft>채팅 초안에 추가</button>
      </form></details>`;
  $('[data-live]', host).onchange = $('[data-frame]', host).onclick = () => send('frame');
  for (const op of ['check', 'fill']) {
    const form = $('[data-' + op + ']', host);
    form.onsubmit = e => { e.preventDefault(); send(op, { value:$('input', form).value }); };
  }
  const style = $('[data-style]', host), select = $('select', style);
  const color = $('[type=color]', style), length = $('[type=number]', style);
  select.onchange = () => { color.hidden = select.selectedIndex > 1; length.hidden = !color.hidden; };
  style.onsubmit = event => {
    event.preventDefault();
    send('style', { key:select.value, value:color.hidden ? length.value : color.value });
  };
  $('[data-clear-selection]', host).onclick = () => send('clearSelection');
  $('[data-save]', host).onclick = async () => {
    const sheet=$('[data-sheet]',host).value;
    if (await confirmHubMessage(sheet ? sheet+' 파일에 미리 적용한 스타일을 추가할까요?' :
      '선택 해제한 요소를 포함해 미리 적용한 모든 스타일을 시작 HTML의 head에 추가할까요?')) send('apply',{sheet});
  };
}
