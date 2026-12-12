'use strict';

function mountDiffComments(pre, { lines, file, staged, version, untracked, scope, render }) {
  const bar = pre.nextElementSibling;
  let old = 0, next = untracked ? 1 : 0, anchor = -1;
  const rows = [...pre.children];
  const refs = lines.map((line, i) => {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (h) { old = +h[1]; next = +h[2]; return; }
    if ((!old && !next) || !/^[+ -]/.test(line)) return;
    const ref = line[0] === '-' ? '-' + old : '+' + next;
    if (line[0] !== '+') old++;
    if (line[0] !== '-') next++;
    const row = rows[i];
    row.tabIndex = 0;
    row.title = '줄 선택 · Shift로 범위 선택';
    row.setAttribute('role','button');
    row.dataset.line = ref;
    row.onclick = e => choose(i, e.shiftKey);
    row.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i,e.shiftKey); }
    };
    return ref;
  });
  function choose(index, extend) {
    if (!extend || anchor < 0) anchor = index;
    const start = Math.min(anchor,index), end = Math.max(anchor,index);
    rows.forEach((row,i) => row.classList.toggle('selected-change', i >= start && i <= end));
    const where = file + ':' + refs[start] + (end > start ? ' ~ ' + refs[end] : '');
    const actions = version && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      ? staged ? [['unstage','선택 해제']] : [['stage','선택 스테이지'],['revert','선택 되돌리기']] : [];
    bar.hidden = false;
    bar.innerHTML = '<code>' + esc(where) + '</code><form class="review-controls"><input aria-label="줄 코멘트" placeholder="수정 지시 또는 질문" required><button class="btn-sm primary">채팅에 넣기</button></form><div class="review-controls"></div>';
    $('form',bar).onsubmit = e => {
      e.preventDefault();
      const value = $('input',bar).value.trim();
      if (value) deliverDiffComment(where, lines.slice(start,end+1), value);
    };
    for (const [action,label] of actions) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn-sm'; b.textContent = label;
      b.onclick = async () => {
        if (action === 'revert' && !confirm(where + ' 선택 범위를 백업한 뒤 되돌릴까요?')) return;
        b.disabled = true;
        try {
          await api('/api/git/range', { method:'POST', requireOk:true, body:{ ...scope, file, version, start, end, action } });
          await render();
        } catch (err) { toast(err.message, 5000, 'danger'); b.disabled = false; }
      };
      bar.lastChild.append(b);
    }
  }
}

function deliverDiffComment(where, lines, value) {
  const text = lines.length ? [where, '```diff', ...lines, '```', value].join('\n') : value;
  if (stageReviewInChat(text, '')) { toast('채팅 초안에 추가했습니다.'); return; }
  const terms = state.terms.filter(t => t.exited === null && ['codex','claude','agy'].includes(t.agent));
  const drawer = openDrawer({ title:'검토할 세션', focus:true, bodyHTML:'<div data-diff-target></div>' });
  const target = $('[data-diff-target]',drawer);
  if (!terms.length) target.textContent = '실행 중인 CLI 세션이 없습니다.';
  for (const t of terms) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-sm'; b.textContent = t.agent + ' · ' + t.title + ' · t:' + t.id;
    b.onclick = () => { drawer.close(); stageReviewInChat(text, '', { kind:'term', id:t.id }, { navigate:true }); };
    target.append(b);
  }
}
