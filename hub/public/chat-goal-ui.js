'use strict';

window.HUB_GOAL_UI = (() => {
  const STATUS_META = {
    active: { label: '활성', icon: '●' },
    paused: { label: '일시정지', icon: '⏸' },
    confirm: { label: '확인 필요', icon: '!' },
    done: { label: '완료', icon: '✓' },
    failed: { label: '실패', icon: '!' },
  };

  function normalizeStatus(goal) {
    if (!goal || typeof goal !== 'object') return 'active';
    const raw = String(goal.status || '').toLowerCase().trim();
    if (raw === 'paused' || goal.paused === true) return 'paused';
    if (raw === 'failed' || raw === 'error') return 'failed';
    if (raw === 'done' || raw === 'complete' || raw === 'completed' || raw === 'cleared' || raw === 'achieved') return 'done';
    if (raw === 'confirm' || raw === 'needs_confirm' || raw === 'attention' || raw === 'blocked' || raw === 'pending') return 'confirm';
    if (goal.active === false && !raw) return 'paused';
    return 'active';
  }

  function isReadOnly() {
    return !!window.HUB_RELAY_READONLY;
  }

  function makeBtn(label, action, cls = 'ghost btn-sm goal-btn') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.dataset.goalAction = action;
    b.textContent = label;
    return b;
  }

  function confirmGoal(anchor, onKeep, onConfirm, local = false) {
    const panel = document.createElement('div');
    panel.className = 'chat-quote-bar';
    panel.dataset.goalConfirm = '';
    panel.setAttribute('role','group');
    panel.setAttribute('aria-label',local ? '이 기기에만 달성으로 기록할까요?' : '현재 목표를 삭제할까요?');
    panel.innerHTML = local ? `<div><strong>이 기기에만 달성으로 기록할까요?</strong>
      <span>Codex 목표와 실행 상태는 바뀌지 않습니다.</span></div>
      <button type="button" class="ghost btn-sm goal-btn">취소</button>
      <button type="button" class="ghost btn-sm goal-btn">달성 기록</button>` : `<strong>현재 목표를 삭제할까요?</strong>
      <button type="button" class="ghost btn-sm">목표 유지</button>
      <button type="button" class="danger btn-sm">목표 삭제</button>`;
    const [keep, confirm] = panel.querySelectorAll('button');
    keep.onclick = () => { panel.remove(); onKeep(); };
    panel.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); keep.click(); }
    };
    confirm.onclick = () => {
      if (!panel.isConnected) return;
      panel.remove();
      onConfirm();
    };
    anchor.before(panel);
    keep.focus({preventScroll:true});
    return panel;
  }

  // This device's acknowledgement is independent of native Goal and SMART status.
  function localAchievement(bar, actions, form, currentSession) {
    const mark = makeBtn('달성', 'complete');
    const undo = makeBtn('달성 해제', 'uncomplete');
    const badge = document.createElement('span');
    badge.dataset.goalLocal = '';
    badge.setAttribute('role','status');
    badge.textContent = '사용자 달성 확인 · 이 기기';
    actions.before(badge);
    actions.prepend(mark, undo);
    let session, version, panel;
    const key = () => 'ach.goal.confirmed.' + session;
    const allowed = () => version && bar.isConnected && !isReadOnly() &&
      !bar.hasAttribute('aria-busy') && currentSession?.() === session;
    function refresh() {
      let saved = false;
      try { saved = !!version && localStorage.getItem(key()) === version; } catch {}
      badge.hidden = undo.hidden = !saved;
      mark.hidden = !version || saved;
    }
    function dismiss() {
      if (!panel) return;
      panel.remove();
      panel = null;
      actions.inert = form.inert = false;
    }
    function change(done) {
      dismiss();
      if (!allowed()) return;
      try {
        if (done) localStorage.setItem(key(), version);
        else if (localStorage.getItem(key()) === version) localStorage.removeItem(key());
      } catch { toast('이 기기에 달성 기록을 저장할 수 없습니다.', 4000, 'danger'); }
      refresh();
      (undo.hidden ? mark : undo).focus({preventScroll:true});
    }
    mark.onclick = () => {
      if (panel || !allowed()) return;
      actions.inert = form.inert = true;
      panel = confirmGoal(form, () => { dismiss(); mark.focus({preventScroll:true}); }, () => change(true), true);
    };
    undo.onclick = () => change(false);
    bar.syncAchievement = (goal, writable) => {
      const sid = writable && !isReadOnly() && currentSession?.();
      const next = sid && normalizeStatus(goal) !== 'done' && Number.isSafeInteger(goal?.goalVersion)
        ? String(goal.goalVersion) : '';
      if (session !== sid || version !== next) dismiss();
      session = sid;
      version = next;
      refresh();
    };
  }

  function createGoalBar(onSendCommand, currentSession) {
    const bar = document.createElement('section');
    bar.className = 'goal-bar';
    bar.setAttribute('data-session-goal', '');
    bar.setAttribute('aria-label', '세션 목표');
    bar.hidden = true;

    const main = document.createElement('div');
    main.className = 'goal-bar-main';

    const badge = document.createElement('span');
    badge.className = 'goal-badge';
    badge.setAttribute('data-goal-badge', '');
    const badgeIco = document.createElement('span');
    badgeIco.className = 'goal-badge-ico';
    badgeIco.setAttribute('aria-hidden', 'true');
    const badgeTxt = document.createElement('span');
    badgeTxt.className = 'goal-badge-txt';
    badge.append(badgeIco, badgeTxt);

    const detail = document.createElement('details');
    detail.className = 'goal-objective';
    const obj = document.createElement('summary');
    obj.setAttribute('data-goal-objective', '');
    detail.append(obj, document.createElement('div'));
    const meter = document.createElement('progress');
    meter.max = 100;
    meter.setAttribute('aria-label', '목표 진행률');
    meter.hidden = true;

    const actions = document.createElement('div');
    actions.className = 'goal-actions';
    const btnClear = makeBtn('종료', 'clear');
    btnClear.title = '확인 후 현재 목표를 삭제합니다 (/goal clear)';
    const btnPause = makeBtn('중단', 'pause');
    const btnResume = makeBtn('재개', 'resume');
    const btnEdit = makeBtn('변경', 'edit');
    actions.append(btnPause, btnResume, btnEdit, btnClear);

    main.append(badge, detail, actions);

    const form = document.createElement('form');
    form.className = 'goal-edit-form';
    form.hidden = true;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'goal-edit-input';
    input.name = 'objective';
    input.setAttribute('aria-label', '새 세션 목표');
    input.placeholder = '새 목표를 입력하세요';
    input.maxLength = 12000;
    const btnSave = document.createElement('button');
    btnSave.type = 'submit';
    btnSave.className = 'primary btn-sm goal-btn';
    btnSave.textContent = '저장';
    const btnCancel = makeBtn('취소', 'cancel');
    form.append(input, btnSave, btnCancel);

    badge.setAttribute('role', 'status');
    bar.append(main, meter, form);
    localAchievement(bar, actions, form, currentSession);

    const send = async (cmd) => {
      if (isReadOnly() || bar.hasAttribute('aria-busy')) return;
      bar.setAttribute('aria-busy','true');
      actions.inert = true;
      try {
        const result = await onSendCommand?.(cmd);
        // PTY Screen::idle reserves 1s after input for the CLI to draw a new prompt.
        if (result?.ok) await new Promise(resolve => setTimeout(resolve,1000));
      }
      catch (e) { toast(e.message || '목표 명령을 전송할 수 없습니다.', 4000, 'danger'); }
      finally { actions.inert = false; bar.removeAttribute('aria-busy'); }
    };

    const closeEdit = (restoreFocus = false) => {
      form.hidden = true;
      bar.classList.remove('is-editing');
      btnEdit.setAttribute('aria-expanded', 'false');
      if (restoreFocus) btnEdit.focus({ preventScroll: true });
    };

    const openEdit = () => {
      if (isReadOnly()) return;
      input.value = bar.dataset.goalObjective || obj.textContent || '';
      form.hidden = false;
      bar.classList.add('is-editing');
      btnEdit.setAttribute('aria-expanded', 'true');
      input.focus({ preventScroll: true });
      input.select();
    };

    btnEdit.setAttribute('aria-expanded', 'false');
    btnClear.addEventListener('click', () => send('/goal clear'));
    btnPause.addEventListener('click', () => send('/goal pause'));
    btnResume.addEventListener('click', () => send('/goal resume'));
    btnEdit.addEventListener('click', () => (form.hidden ? openEdit() : closeEdit(true)));
    btnCancel.addEventListener('click', () => closeEdit(true));

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeEdit(true);
      } else if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) {
        e.preventDefault();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isReadOnly()) return closeEdit(true);
      const next = input.value.trim();
      if (/^(clear|pause|resume|status)$/i.test(next)) {
        toast('명령어와 구별할 수 있도록 목표 내용을 구체적으로 입력하세요.');
        return input.focus();
      }
      if (!next) {
        input.focus();
        return;
      }
      send(`/goal ${next}`);
      closeEdit(false);
    });

    return bar;
  }

  function paintGoal(goalBar, goal, writable = true) {
    if (!goalBar || !(goalBar instanceof Element)) return;
    goalBar.syncAchievement?.(goal, writable);
    if (!goal || typeof goal !== 'object') {
      goalBar.hidden = true;
      goalBar.removeAttribute('data-goal-status');
      goalBar.querySelector('.goal-edit-form').hidden = true;
      goalBar.querySelector('.goal-edit-input').value = '';
      goalBar.querySelector('[data-goal-action="edit"]').setAttribute('aria-expanded','false');
      goalBar.querySelector('.goal-objective').open = false;
      return;
    }
    const text = String(goal.objective ?? goal.text ?? goal.goal ?? goal.title ?? '').trim();
    const status = normalizeStatus(goal);
    if (!text && !goal.status && !goal.active) {
      goalBar.hidden = true;
      goalBar.removeAttribute('data-goal-status');
      return;
    }

    const meta = STATUS_META[status] || STATUS_META.active;
    goalBar.hidden = false;
    goalBar.dataset.goalStatus = status;
    goalBar.dataset.goalObjective = text;

    const badgeIco = goalBar.querySelector('.goal-badge-ico');
    const badgeTxt = goalBar.querySelector('.goal-badge-txt');
    const obj = goalBar.querySelector('[data-goal-objective]');
    if (badgeIco) badgeIco.textContent = meta.icon;
    if (badgeTxt) badgeTxt.textContent = meta.label;
    if (obj) {
      obj.textContent = text || '목표 내용이 비어 있습니다.';
      obj.title = text;
      obj.nextElementSibling.textContent = text;
    }

    const meter = goalBar.querySelector('progress');
    const percent = status === 'done' ? 100 : goal.percent;
    meter.hidden = !Number.isFinite(percent);
    if (!meter.hidden) meter.value = Math.max(0, Math.min(100, percent));
    const ro = isReadOnly() || !writable;
    goalBar.querySelector('.goal-actions').hidden = ro;
    const btnClear = goalBar.querySelector('[data-goal-action="clear"]');
    const btnPause = goalBar.querySelector('[data-goal-action="pause"]');
    const btnResume = goalBar.querySelector('[data-goal-action="resume"]');
    const btnEdit = goalBar.querySelector('[data-goal-action="edit"]');
    const btnSave = goalBar.querySelector('.goal-edit-form button[type="submit"]');
    const input = goalBar.querySelector('.goal-edit-input');

    if (btnPause) btnPause.hidden = status !== 'active' && status !== 'confirm';
    if (btnResume) btnResume.hidden = status !== 'paused';
    if (btnClear) btnClear.disabled = ro;
    if (btnPause) btnPause.disabled = ro;
    if (btnResume) btnResume.disabled = ro;
    if (btnEdit) btnEdit.disabled = ro;
    if (btnSave) btnSave.disabled = ro;
    if (input) input.disabled = ro;
    if (ro) {
      const form = goalBar.querySelector('.goal-edit-form');
      if (form && !form.hidden) {
        form.hidden = true;
        goalBar.classList.remove('is-editing');
        btnEdit?.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function stripAnsi(line) {
    return String(line ?? '')
      .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
      .trimEnd()
      .replace(/^\s*[│┃]/, '')
      .replace(/[│┃]$/, '')
      .trimEnd();
  }

  function isFooterOrComposerLine(trimmed) {
    if (!trimmed) return true;
    if (/^[─━═·╰╯└┘┌┐├┤┬┴┼╭╮]+$/.test(trimmed)) return true;
    if (/\?\s*for\s+shortcuts/i.test(trimmed)) return true;
    if (/\b\d+%\s*(?:left|context|remaining)\b/i.test(trimmed)) return true;
    if (/^(?:~\/|[A-Za-z]:\\|\/(?:home|Users|tmp|var|workspace)\b)/.test(trimmed)) return true;
    if (/^(?:gpt|o[1-9]|claude|gemini)[\w.-]*(?:\s+[\w.-]+){0,3}$/i.test(trimmed) && !/^\d+[.)]\s/.test(trimmed)) return true;
    if (/^[›❯>]\s*$/.test(trimmed)) return true;
    if (/^[›❯>]\s+(?:ask codex|type a message|send a message|follow up|explain this|find a bug|summarize)/i.test(trimmed)) return true;
    if (/(?:navigate[^\n]*(?:select|enter)|enter\s+(?:to\s+)?(?:confirm|select|submit)|arrow keys to select|(?:enter|엔터)(?:키)?(?:로|를 눌러|\s*[:·])\s*(?:확인|선택))/i.test(trimmed)) return true;
    if (/^esc\s+(?:to\s+)?(?:back|skip|cancel|deny|reject|close|quit)/i.test(trimmed)) return true;
    if (/^press\s+(?:enter|esc)/i.test(trimmed)) return true;
    return false;
  }

  function parseNonBottomPrompt(lines) {
    if (!Array.isArray(lines) || !lines.length) return null;
    const cleaned = lines.slice(-64).map(stripAnsi);
    while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
    if (cleaned.length < 3) return null;

    const goalTitleRe = /^(?:(?:replace|clear|delete|remove|resume|pause|stop|update)(?: (?:the|current|paused|this))? goal|(?:현재\s*)?목표.{0,24}(?:삭제|지우|교체|재개|중단|변경).{0,15})[?？]$/i;
    const choiceLineRe = /^(?:([›❯>●])\s*)?(\d+)[.)]\s+(.+)$/;

    // Capture footer lines stripped from the bottom (below the menu).
    let end = cleaned.length;
    const footerLines = [];
    while (end > 0) {
      const t = cleaned[end - 1].trim();
      if (!t || isFooterOrComposerLine(t)) {
        if (t) footerLines.unshift(t);
        end--;
        continue;
      }
      // Also strip a single trailing standalone composer prompt line below a numbered menu
      if (/^[›❯>]\s+\S/.test(t) && !choiceLineRe.test(t) && end > 2) {
        const hasMenuAbove = cleaned.slice(Math.max(0, end - 12), end - 1).some((l) => choiceLineRe.test(l.trimStart()));
        if (hasMenuAbove) {
          footerLines.unshift(t);
          end--;
          continue;
        }
      }
      break;
    }

    const body = cleaned.slice(0, end);
    if (body.length < 3) return null;

    // If a trailing choice menu wasn't at the end of body, locate the last block of choices.
    let menuEnd = body.length - 1;
    while (menuEnd >= 0 && !choiceLineRe.test(body[menuEnd].trimStart())) {
      menuEnd--;
    }
    let choices = [];
    let firstChoiceIdx = -1;

    if (menuEnd >= 0) {
      const choicesReversed = [];
      let pendingWrap = [];
      for (let i = menuEnd; i >= 0; i--) {
        const raw = body[i];
        const mNum = choiceLineRe.exec(raw.trimStart());
        if (mNum) {
          const label = [mNum[3].trim(), ...pendingWrap].join(' ').trim();
          pendingWrap = [];
          choicesReversed.push({
            num: Number(mNum[2]),
            label,
            selected: !!mNum[1],
            isWriteIn: /write-in|type (?:your|something|custom)|직접\s*입력|기타\s*(?:입력)?|\bother\b/i.test(label),
          });
          firstChoiceIdx = i;
          if (Number(mNum[2]) === 1) break;
          continue;
        }
        if (choicesReversed.length === 0 && !raw.trim()) continue;
        const isHeader = /^\s*(?:Question(?:\s+\d+\/\d+)?:?|Do you want to|Allow Codex to|Trust (?:this|the)|[?●•─━═·])/i.test(raw);
        if (raw.trim() && !isHeader && !/^\s*[›❯>]/.test(raw) && choicesReversed.length > 0) {
          pendingWrap.unshift(raw.trim());
          continue;
        }
        if (choicesReversed.length > 0) break;
      }
      choices = choicesReversed.reverse();
    }

    // Fallback for unnumbered 2-choice goal confirmation modals
    if (choices.length < 2 || choices.filter((c) => c.selected).length !== 1 || !choices.every((c, i) => c.num === i + 1)) {
      const tailSlice = body.slice(-6);
      const qRel = tailSlice.findIndex((l) => goalTitleRe.test(l.trim()));
      if (qRel >= 0 && tailSlice.length - qRel >= 3) {
        const qAbs = body.length - tailSlice.length + qRel;
        const pair = body.slice(qAbs + 1).filter((l) => l.trim()).slice(0, 2)
          .map((line) => /^(?:([›❯>●])\s*)?(.+)$/.exec(line.trim()));
        const labels = pair.map((m) => m?.[2] || '');
        if (pair.length === 2 && pair.filter((m) => m?.[1]).length === 1 &&
          labels.some((t) => /^(?:yes|clear|replace|delete|remove|resume|예|삭제|교체|재개|확인)(?:$|[ ,(])/i.test(t)) &&
          labels.some((t) => /^(?:no|cancel|keep|아니요|취소|유지)(?:$|[ ,(])/i.test(t))) {
          firstChoiceIdx = qAbs + 1;
          choices = pair.map((m, i) => ({
            num: i + 1,
            label: m[2].trim(),
            selected: !!m[1],
            isWriteIn: false,
          }));
        } else {
          return null;
        }
      } else {
        return null;
      }
    }

    const qStart = (() => {
      for (let i = firstChoiceIdx - 1; i >= Math.max(0, firstChoiceIdx - 8); i--) {
        const t = body[i].trim();
        if (goalTitleRe.test(t) || /^\s*(?:Question\s+\d+\/\d+:|Do you want to|Allow Codex to|Trust (?:this|the))/i.test(body[i])) return i;
      }
      return Math.max(0, firstChoiceIdx - 4);
    })();
    const qLines = body.slice(qStart, firstChoiceIdx).map((l) => l.trim()).filter((l) => l && !/^[─━═·╭╮╰╯└┘┌┐]+$/.test(l));
    if (!qLines.length) return null;
    if (goalTitleRe.test(qLines[0])) {
      for (let i = qLines.length - 1; i > 0; i--) {
        qLines[i] = qLines[i].replace(/^.*?\s{2,}((?:New objective|Goal):)/i, '$1');
        if (/^(?:GP(?:T[\w.-]*)?|›\s*)$/.test(qLines[i])) qLines.splice(i, 1);
      }
    }

    const isGoalModal = qLines.some((l) => goalTitleRe.test(l));
    const question = qLines.join('\n') || '선택이 필요합니다';
    const title = qLines[0] || question;
    const selectedIndex = choices.findIndex((c) => c.selected);
    const footer = footerLines.join('\n');
    const multi = /space\s+toggle.*enter\s+submit/i.test(footer);
    const key = JSON.stringify([question, selectedIndex, choices.map((c) => c.label), multi]);

    return {
      kind: isGoalModal ? 'goal-confirm' : 'non-bottom-choice',
      title,
      question,
      choices,
      selectedIndex,
      key,
      multi,
      footer,
    };
  }

  return { createGoalBar, paintGoal, parseNonBottomPrompt, confirmClear: confirmGoal };
})();
