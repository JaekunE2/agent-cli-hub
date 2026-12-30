'use strict';

window.HUB_GOAL_UI = (() => {
  const STATUS_META = {
    active: { label: '활성', icon: '●' },
    paused: { label: '일시정지', icon: '⏸' },
    confirm: { label: '확인 필요', icon: '!' },
    done: { label: '완료', icon: '✓' },
  };

  function normalizeStatus(goal) {
    if (!goal || typeof goal !== 'object') return 'active';
    const raw = String(goal.status || '').toLowerCase().trim();
    if (raw === 'paused' || goal.paused === true) return 'paused';
    if (raw === 'done' || raw === 'completed' || raw === 'cleared' || raw === 'achieved') return 'done';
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

  function createGoalBar(onSendCommand) {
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

    const obj = document.createElement('span');
    obj.className = 'goal-objective';
    obj.setAttribute('data-goal-objective', '');

    const actions = document.createElement('div');
    actions.className = 'goal-actions';
    const btnDone = makeBtn('달성', 'clear');
    const btnPause = makeBtn('중단', 'pause');
    const btnResume = makeBtn('재개', 'resume');
    const btnEdit = makeBtn('변경', 'edit');
    actions.append(btnDone, btnPause, btnResume, btnEdit);

    main.append(badge, obj, actions);

    const form = document.createElement('form');
    form.className = 'goal-edit-form';
    form.hidden = true;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'goal-edit-input';
    input.name = 'objective';
    input.setAttribute('aria-label', '새 세션 목표');
    input.placeholder = '새 목표를 입력하세요';
    input.maxLength = 500;
    const btnSave = document.createElement('button');
    btnSave.type = 'submit';
    btnSave.className = 'primary btn-sm goal-btn';
    btnSave.textContent = '저장';
    const btnCancel = makeBtn('취소', 'cancel');
    form.append(input, btnSave, btnCancel);

    bar.append(main, form);

    const send = (cmd) => {
      if (isReadOnly()) return;
      onSendCommand?.(cmd);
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
    btnDone.addEventListener('click', () => send('/goal clear'));
    btnPause.addEventListener('click', () => send('/goal pause'));
    btnResume.addEventListener('click', () => send('/goal resume'));
    btnEdit.addEventListener('click', () => (form.hidden ? openEdit() : closeEdit(true)));
    btnCancel.addEventListener('click', () => closeEdit(true));

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeEdit(true);
      } else if (e.key === 'Enter' && e.isComposing) {
        e.preventDefault();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isReadOnly()) return closeEdit(true);
      const next = input.value.trim();
      if (!next) {
        input.focus();
        return;
      }
      send(`/goal ${next}`);
      closeEdit(false);
    });

    return bar;
  }

  function paintGoal(goalBar, goal) {
    if (!goalBar || !(goalBar instanceof Element)) return;
    if (!goal || typeof goal !== 'object') {
      goalBar.hidden = true;
      goalBar.removeAttribute('data-goal-status');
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
    }

    const ro = isReadOnly();
    const btnDone = goalBar.querySelector('[data-goal-action="clear"]');
    const btnPause = goalBar.querySelector('[data-goal-action="pause"]');
    const btnResume = goalBar.querySelector('[data-goal-action="resume"]');
    const btnEdit = goalBar.querySelector('[data-goal-action="edit"]');
    const btnSave = goalBar.querySelector('.goal-edit-form button[type="submit"]');
    const input = goalBar.querySelector('.goal-edit-input');

    if (btnPause) btnPause.hidden = status !== 'active' && status !== 'confirm';
    if (btnResume) btnResume.hidden = status !== 'paused';
    if (btnDone) btnDone.disabled = ro;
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

  return { createGoalBar, paintGoal, parseNonBottomPrompt };
})();
