// ---------- Session Chains, Playbook Extractor & External Triggers UI ----------
'use strict';

(function () {
  function fmtTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  }

  function liveTermsList() {
    return (typeof state !== 'undefined' && Array.isArray(state?.terms) ? state.terms : []).filter((t) => t.exited === null);
  }

  function activeSessionKey() {
    if (typeof state === 'undefined' || !state?.sel) return '';
    if (state.sel.kind === 'term' || state.sel.kind === 'recent') return `${state.sel.kind}:${state.sel.id}`;
    return '';
  }

  async function openAutomationDrawer(initialTab = 'chains') {
    let tab = initialTab;
    const d = openDrawer({
      title: '자동화 · 체인 / 플레이북 / 외부 트리거',
      focus: true,
      bodyHTML: `<div data-auto-root style="display:flex;flex-direction:column;gap:12px">
        <div class="seg" role="tablist" aria-label="자동화 메뉴">
          <button type="button" role="tab" class="btn-sm" data-auto-tab="chains">세션 체인</button>
          <button type="button" role="tab" class="btn-sm" data-auto-tab="playbook">플레이북 자산화</button>
          <button type="button" role="tab" class="btn-sm" data-auto-tab="triggers">외부 트리거</button>
        </div>
        <div data-auto-body></div>
        <div data-auto-status role="status" class="ums"></div>
      </div>`,
    });

    const root = $('[data-auto-root]', d);
    const bodyEl = $('[data-auto-body]', root);
    const statusEl = $('[data-auto-status]', root);

    const syncTabs = () => {
      root.querySelectorAll('[data-auto-tab]').forEach((b) => {
        const on = b.dataset.autoTab === tab;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
    };

    const renderChains = async () => {
      const terms = liveTermsList();
      const termOpts = terms.map((t) => `<option value="${esc(t.id)}">t:${esc(t.id)} · ${esc((typeof termLabel === 'function' ? termLabel(t) : t.title) || t.agent || 'session')}</option>`).join('');
      const res = await api('/api/chains', { requireOk: true });
      if (!d.isConnected || tab !== 'chains') return;
      const chains = res.chains || [];
      bodyEl.innerHTML = `<form data-ch-form class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
        <strong>선행 세션 완료 시 자동 후속 지시</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <select class="btn-sm" name="sourceTermId" aria-label="선행 세션" required>${termOpts || '<option value="">활성 세션 없음</option>'}</select>
          <span class="ums">완료 시 →</span>
          <select class="btn-sm" name="targetTermId" aria-label="대상 세션" required>${termOpts || '<option value="">활성 세션 없음</option>'}</select>
        </div>
        <textarea class="btn-sm" name="promptTemplate" rows="3" required placeholder="후속 프롬프트 ({{lastReply}}를 넣으면 선행 응답이 치환됩니다)"></textarea>
        <div class="row" style="justify-content:space-between">
          <label class="row" style="gap:4px"><input type="checkbox" name="includeLastReply" checked> 선행 응답 요약 자동 첨부</label>
          <button type="submit" class="primary btn-sm" ${terms.length < 2 ? 'disabled' : ''}>체인 등록</button>
        </div>
      </form>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${chains.map((c) => `<div class="pg-card" style="padding:8px 10px;display:flex;justify-content:space-between;gap:8px;align-items:center">
          <div style="min-width:0">
            <div><span class="badge ${c.state === 'waiting' ? 'c' : c.state === 'triggered' ? 'ok' : 'warn'}">${esc(c.state)}</span> <strong>t:${esc(c.sourceTermId)} → ${c.targetMode === 'new' ? `새 ${esc(c.targetAgent)}` : `t:${esc(c.targetTermId)}`}</strong></div>
            <div class="ums">${esc(c.promptTemplate.slice(0, 80))}${c.lastError ? ` · 오류: ${esc(c.lastError)}` : ''}</div>
          </div>
          <button type="button" class="btn-sm ghost danger" data-ch-del="${esc(c.id)}" data-ch-mode="${c.state === 'waiting' ? 'cancel' : 'remove'}">${c.state === 'waiting' ? '취소' : '삭제'}</button>
        </div>`).join('') || '<div class="ums">등록된 세션 체인이 없습니다.</div>'}
      </div>`;
      const form = $('[data-ch-form]', bodyEl);
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        try {
          await api('/api/chains', {
            method: 'POST', requireOk: true,
            body: {
              sourceTermId: String(fd.get('sourceTermId') || ''),
              targetMode: 'existing',
              targetTermId: String(fd.get('targetTermId') || ''),
              promptTemplate: String(fd.get('promptTemplate') || ''),
              includeLastReply: !!fd.get('includeLastReply'),
            },
          });
          statusEl.textContent = '세션 체인이 등록되었습니다.';
          await renderChains();
        } catch (err) { statusEl.textContent = err.message || '체인 등록 실패'; }
      };
    };

    const renderPlaybook = () => {
      const sk = activeSessionKey();
      bodyEl.innerHTML = `<div class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
        <strong>현재 세션을 재사용 가능한 스킬(SKILL.md)로 추출</strong>
        <div class="ums">대상 세션: <code>${esc(sk || '선택된 세션 없음')}</code> · 시크릿과 개인 경로는 자동 마스킹됩니다.</div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <input class="btn-sm" data-pb-name placeholder="플레이북 이름 (예: deploy-hotfix)" style="flex:1;min-width:160px">
          <button type="button" class="primary btn-sm" data-pb-draft ${sk ? '' : 'disabled'}>초안 추출</button>
        </div>
        <div data-pb-editor hidden style="display:flex;flex-direction:column;gap:6px">
          <input class="btn-sm" data-pb-slug placeholder="영문 slug (예: deploy-hotfix)">
          <textarea class="btn-sm" data-pb-content rows="12" style="font-family:var(--mono);resize:vertical"></textarea>
          <div class="row" style="justify-content:flex-end">
            <button type="button" class="primary btn-sm" data-pb-save>Vault 스킬로 저장</button>
          </div>
        </div>
      </div>`;
    };

    const renderTriggers = async () => {
      const [rRes, lRes] = await Promise.all([
        api('/api/triggers/rules', { requireOk: true }),
        api('/api/triggers/logs', { requireOk: true }),
      ]);
      if (!d.isConnected || tab !== 'triggers') return;
      const rules = rRes.rules || [];
      const logs = lRes.logs || [];
      const defCwd = (typeof state !== 'undefined' && state?.sel?.kind === 'term'
        ? liveTermsList().find((t) => String(t.id) === String(state.sel.id))?.cwd : '') || '';

      bodyEl.innerHTML = `<form data-tr-form class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
        <strong>외부 이슈 · 메신저 웹훅 트리거 (HMAC-SHA256 필수)</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <input class="btn-sm" name="name" required placeholder="규칙 이름" style="flex:1;min-width:130px">
          <select class="btn-sm" name="source"><option value="github">GitHub</option><option value="slack">Slack</option><option value="generic">Generic</option></select>
          <select class="btn-sm" name="agent"><option value="codex">Codex</option><option value="claude">Claude</option><option value="agy">AGY</option></select>
        </div>
        <input class="btn-sm" name="repoCwd" required placeholder="대상 저장소 절대 경로" value="${esc(defCwd)}">
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <input class="btn-sm" name="matchText" placeholder="키워드 필터 (선택)" style="flex:1">
          <label class="row" style="gap:4px"><input type="checkbox" name="useWorktree" checked> 격리 worktree 사용</label>
        </div>
        <textarea class="btn-sm" name="promptTemplate" rows="2" placeholder="실행 프롬프트 템플릿 (선택)"></textarea>
        <div class="row" style="justify-content:flex-end">
          <button type="submit" class="primary btn-sm">규칙 생성</button>
        </div>
      </form>
      <div data-tr-secret class="pg-card" hidden style="padding:8px 10px"></div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${rules.map((r) => `<div class="pg-card" style="padding:8px 10px">
          <div class="row" style="justify-content:space-between;gap:6px;flex-wrap:wrap">
            <div><span class="badge">${esc(r.source)}</span> <strong>${esc(r.name)}</strong> <span class="ums">${esc(r.agent)}</span></div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn-sm ghost" data-tr-test="${esc(r.id)}">테스트</button>
              <button type="button" class="btn-sm ghost danger" data-tr-del="${esc(r.id)}">삭제</button>
            </div>
          </div>
          <div class="ums" style="word-break:break-all">POST <code>/api/triggers/webhook/${esc(r.id)}</code> · ${esc(r.repoCwd)}</div>
        </div>`).join('') || '<div class="ums">등록된 트리거 규칙이 없습니다.</div>'}
      </div>
      ${logs.length ? `<details class="pg-card" style="padding:8px 10px"><summary class="ums" style="cursor:pointer">최근 실행 로그 (${logs.length})</summary>
        ${logs.slice(0, 12).map((l) => `<div class="ums" style="margin-top:4px">${esc(fmtTime(l.at))} · [${esc(l.status)}] ${esc(l.ruleName || l.ruleId)} ${esc(l.title || l.reason || '')}</div>`).join('')}
      </details>` : ''}`;

      const form = $('[data-tr-form]', bodyEl);
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        try {
          const res = await api('/api/triggers/rules', {
            method: 'POST', requireOk: true,
            body: {
              name: String(fd.get('name') || ''),
              source: String(fd.get('source') || 'github'),
              agent: String(fd.get('agent') || 'codex'),
              repoCwd: String(fd.get('repoCwd') || ''),
              matchText: String(fd.get('matchText') || ''),
              useWorktree: !!fd.get('useWorktree'),
              promptTemplate: String(fd.get('promptTemplate') || ''),
            },
          });
          await renderTriggers();
          const secBox = $('[data-tr-secret]', bodyEl);
          if (secBox && res.secret) {
            secBox.hidden = false;
            secBox.innerHTML = `<div class="ums"><strong>HMAC Secret (지금 1회만 표시됩니다 — 안전한 곳에 저장하세요):</strong></div><code style="word-break:break-all">${esc(res.secret)}</code>`;
          }
          statusEl.textContent = '트리거 규칙이 생성되었습니다.';
        } catch (err) { statusEl.textContent = err.message || '규칙 생성 실패'; }
      };
    };

    const paint = async () => {
      syncTabs();
      statusEl.textContent = '';
      if (tab === 'chains') await renderChains();
      else if (tab === 'playbook') renderPlaybook();
      else await renderTriggers();
    };

    root.onclick = async (ev) => {
      const tabBtn = ev.target.closest('[data-auto-tab]');
      if (tabBtn) {
        tab = tabBtn.dataset.autoTab;
        await paint();
        return;
      }
      const chDel = ev.target.closest('[data-ch-del]');
      if (chDel) {
        await api(`/api/chains?id=${encodeURIComponent(chDel.dataset.chDel)}&mode=${encodeURIComponent(chDel.dataset.chMode || 'cancel')}`, { method: 'DELETE', requireOk: true });
        await renderChains();
        return;
      }
      if (ev.target.closest('[data-pb-draft]')) {
        const name = $('[data-pb-name]', bodyEl)?.value?.trim() || '';
        const res = await api('/api/playbook/draft', { method: 'POST', requireOk: true, body: { session: activeSessionKey(), name } });
        const ed = $('[data-pb-editor]', bodyEl);
        ed.hidden = false;
        $('[data-pb-slug]', ed).value = res.slug || '';
        $('[data-pb-content]', ed).value = res.content || '';
        statusEl.textContent = `초안 추출 완료 (단계 ${res.stepCount || 0} · 참고 파일 ${res.fileCount || 0})`;
        return;
      }
      if (ev.target.closest('[data-pb-save]')) {
        const slug = $('[data-pb-slug]', bodyEl)?.value?.trim() || '';
        const content = $('[data-pb-content]', bodyEl)?.value || '';
        const res = await api('/api/playbook/save', { method: 'POST', requireOk: true, body: { slug, content } });
        statusEl.textContent = `Vault 스킬 저장 완료: ${res.slug}/SKILL.md`;
        toast('플레이북 스킬이 저장되었습니다.');
        return;
      }
      const trTest = ev.target.closest('[data-tr-test]');
      if (trTest) {
        const res = await api('/api/triggers/test', { method: 'POST', requireOk: true, body: { ruleId: trTest.dataset.trTest } });
        statusEl.textContent = `테스트 결과: ${res.dryRun ? '프롬프트 생성 성공 (dry-run)' : JSON.stringify(res)}`;
        return;
      }
      const trDel = ev.target.closest('[data-tr-del]');
      if (trDel) {
        await api(`/api/triggers/rules?id=${encodeURIComponent(trDel.dataset.trDel)}`, { method: 'DELETE', requireOk: true });
        await renderTriggers();
      }
    };

    await paint();
  }

  window.openAutomationDrawer = openAutomationDrawer;
})();
