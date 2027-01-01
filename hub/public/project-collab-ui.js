'use strict';

(function () {
  const STATUS_LABELS = {
    delivered: ['전달됨', ''],
    manual_ack: ['수동 확인', 'warn'],
    in_progress: ['처리 중', 'active'],
    answered: ['답변 완료', 'ok'],
    rejected: ['거절됨', 'lim'],
    expired: ['만료됨', 'lim'],
    held: ['보류', 'warn'],
    stopped: ['중단됨', 'lim'],
  };

  const EVENT_LABELS = {
    turn_finished: '턴 종료 (참고용)',
    verification_passed: '검증 성공',
    verification_failed: '검증 실패',
    review_approved: '검토 승인',
    review_rejected: '검토 반려',
    question_answered: '질문 답변 완료',
  };

  let activeState = {
    projectId: '',
    container: null,
    snapshot: null,
    selectedRecipient: '',
    statusFilter: 'all',
    replyingId: '',
    refreshTimer: null,
    lastUpdatedAt: 0,
  };

  function ensureStyles() {
    if (document.getElementById('pj-collab-styles')) return;
    const style = document.createElement('style');
    style.id = 'pj-collab-styles';
    style.textContent = `
      .pj-collab { display:flex; flex-direction:column; gap:14px; }
      .pj-collab-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:var(--surface); }
      .pj-collab-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%,320px), 1fr)); gap:12px; }
      .pj-collab :is(input,select,textarea,button) { max-width:100% }
      .pj-collab-card { min-width:0;overflow-wrap:anywhere;border:1px solid var(--line); border-radius:10px; background:var(--surface); padding:12px; display:flex; flex-direction:column; gap:10px; }
      .pj-collab-card h4 { margin:0; font-size:13.5px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .pj-collab-list { display:flex; flex-direction:column; gap:8px; max-height:420px; overflow:auto; }
      .pj-collab-item { border:1px solid var(--line); border-radius:8px; padding:9px 10px; background:var(--bg); display:flex; flex-direction:column; gap:6px; }
      .pj-collab-meta { display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:11.5px; color:var(--muted); font-variant-numeric:tabular-nums; }
      .pj-collab-body { font-size:12.5px; line-height:1.45; white-space:pre-wrap; word-break:break-word; }
      .pj-collab-form { display:flex; flex-direction:column; gap:6px; padding-top:6px; border-top:1px solid var(--line); }
      .pj-collab-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
      .pj-collab-row > select, .pj-collab-row > input { flex:1 1 120px; min-width:0; }
      .pj-collab-graph { width:100%; min-height:200px; border:1px solid var(--line); border-radius:8px; background:var(--bg); overflow:hidden; }
      .pj-collab-graph svg { width:100%; height:220px; display:block; }
      .pj-collab-num { font-variant-numeric:tabular-nums; }
       .pj-collab .badge.warn { border-color:var(--warn, #d97706); color:var(--warn, #d97706); }
       .pj-collab .badge.ok { border-color:var(--ok, #16a34a); color:var(--ok, #16a34a); }
       .pj-collab .badge.lim { border-color:var(--danger, #dc2626); color:var(--danger, #dc2626); }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function collabApi(path, method = 'GET', body) {
    const res = await api(path, body ? { method, body } : { method });
    if (res?.error || res?.ok === false) {
      throw new Error(res?.error || '협업 요청에 실패했습니다.');
    }
    return res;
  }

  function memberLabel(m) {
    if (!m) return '미지정';
    return `${m.agent || 'agent'} · ${m.role || 'worker'} (${String(m.sessionId || '').slice(0, 12)})`;
  }

  function statusBadge(status) {
    const [label, tone] = STATUS_LABELS[status] || [status || '대기', ''];
    return `<span class="badge ${tone}">${escapeHtml(label)}</span>`;
  }

  function renderGraphSVG(viz) {
    const nodes = viz?.nodes || [];
    const edges = viz?.edges || [];
    if (!edges.length) {
      return '<div class="empty" style="padding:28px 12px">아직 실제 전달 기록이 있는 에이전트 연결이 없습니다.</div>';
    }
    const w = 640;
    const h = 220;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.34;
    const pos = new Map();
    nodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, nodes.length) - Math.PI / 2;
      pos.set(n.sessionId, {
        x: nodes.length === 1 ? cx : cx + r * Math.cos(angle),
        y: nodes.length === 1 ? cy : cy + r * Math.sin(angle),
        node: n,
      });
    });

    const edgeSvg = edges.map((e, idx) => {
      const a = pos.get(e.fromSessionId);
      const b = pos.get(e.toSessionId);
      if (!a || !b) return '';
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 - (idx % 2 === 0 ? 12 : -12);
      const label = `질문 ${e.questions || 0} · 답장 ${e.replies || 0}`;
      return `
        <path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"
          fill="none" stroke="var(--accent)" stroke-width="1.8" marker-end="url(#pj-collab-arrow)" opacity="0.85" />
        <text x="${mx.toFixed(1)}" y="${(my - 4).toFixed(1)}" text-anchor="middle" fill="var(--muted)" font-size="10.5">${escapeHtml(label)}</text>
      `;
    }).join('');

    const nodeSvg = [...pos.values()].map(({ x, y, node }) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)})">
        <rect x="-64" y="-18" width="128" height="36" rx="8" fill="var(--surface)" stroke="var(--line)" stroke-width="1.4" />
        <text x="0" y="-2" text-anchor="middle" fill="var(--text)" font-size="11.5" font-weight="600">${escapeHtml(node.agent)} · ${escapeHtml(node.role)}</text>
        <text x="0" y="12" text-anchor="middle" fill="var(--muted)" font-size="9.5">${escapeHtml(String(node.sessionId).slice(0, 14))}</text>
      </g>
    `).join('');

    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="실제 전달 기록 기반 협업 그래프">
      <defs>
        <marker id="pj-collab-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
        </marker>
      </defs>
      ${edgeSvg}
      ${nodeSvg}
    </svg>`;
  }

  function scopeWarnings(slot) {
    if (!slot) return '';
    return `<span class="ums">담당 변경 기준 ${Number(slot.revision)}</span>
      ${slot.blocked || slot.overlap ? `<span class="badge lim">${slot.blocked ? '수정 범위 충돌 · 배정 대기' : '수정 예정 경로 겹침'}</span>` : ''}
      ${slot.sensitive ? '<span class="badge lim">민감 경로 · 위임 제한</span>' : ''}`;
  }

  function renderUI(project, snap) {
    ensureStyles();
    const container = activeState.container;
    if (!container) return;
    delete container.dataset.editing;

    const members = snap.members || [];
    const live=(snap.targets||[]).map((t,i)=>t.enabled&&t.state!=='확인 필요'&&t.state!=='8회 한도 도달'
      ? '<option value="'+i+'">'+escapeHtml(t.title)+' · '+escapeHtml(t.agent)+' · t:'+escapeHtml(t.termId)+'</option>':'').filter(Boolean);
    const messages = snap.messages || [];
    const notices = snap.notices || [];
    const claims = snap.claims || {};
    const subs = snap.subscriptions || [];
    const reviews = snap.jointReviews || [];
    const viz = snap.visualization || { nodes: [], edges: [], timeline: [] };

    const filteredMessages = messages.filter(m => {
      if (activeState.selectedRecipient && m.to?.sessionId !== activeState.selectedRecipient && m.from?.sessionId !== activeState.selectedRecipient) return false;
      if (activeState.statusFilter === 'pending') return ['delivered', 'manual_ack', 'in_progress', 'held'].includes(m.status);
      if (activeState.statusFilter === 'done') return ['answered', 'rejected', 'expired', 'stopped'].includes(m.status);
      return true;
    }).slice().reverse();

    const memberOptions = members.map(m => `<option value="${escapeHtml(m.sessionId)}">${escapeHtml(memberLabel(m))}</option>`).join('');
    const taskOptions = (project.tasks || []).map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`).join('');
    const activeCount = messages.filter(m => ['delivered', 'manual_ack', 'in_progress', 'held'].includes(m.status)).length;
    const updatedLabel = activeState.lastUpdatedAt
      ? `갱신 ${new Date(activeState.lastUpdatedAt).toLocaleTimeString()}`
      : '실시간 대기';

    container.innerHTML = `
      <div class="pj-collab" data-collab-project="${escapeHtml(project.id)}">
        <div class="pj-collab-bar">
          <div class="pj-collab-row">
            <strong>프로젝트 내 에이전트 협업</strong>
            <span class="badge">참여 ${members.length}</span>
            <span class="badge ${activeCount ? 'warn' : ''}">미해결 질문 ${activeCount}</span>
            <span class="badge">공지 ${notices.length}</span>
            <span class="badge">담당 배정 ${Object.keys(claims).length}/${(project.tasks || []).length}</span>
          </div>
          <div class="pj-collab-row">
            <span class="ums pj-collab-num" role="status">${escapeHtml(updatedLabel)}</span>
            <button type="button" class="ghost btn-sm" data-collab-refresh>새로고침</button>
          </div>
        </div>

        <div class="pj-collab-card">
          <div class="pj-collab-row">
            <button type="button" class="ghost btn-sm" data-team-wake aria-pressed="${!!snap.teamEnabled}">${snap.teamEnabled?'프로젝트 자동 수신 끄기':'프로젝트 자동 수신 켜기'}</button>
            <span role="status">${snap.teamEnabled?'재시작 후에도 유지 · 새 작업 포함':'프로젝트 자동 수신 꺼짐'}</span>
          </div>
          ${snap.teamEnabled?`<div class="pj-collab-row">
            <button class="ghost btn-sm" type="button" data-team-recover aria-pressed="${!!snap.recoveryEnabled}">${snap.recoveryEnabled?'자동 복구 끄기':'자동 복구 켜기'}</button>
            <small>자동 진행 중 비정상 종료가 확인되면 90초 후 같은 작업 세션을 한 번 복구하고 미착수 선점을 재배정합니다.</small>
          </div>`:''}
          <small>지연·거절은 공동 검토에 기록합니다. 자동 진행 중에는 작업을 마친 담당자의 미착수 선점을 반납합니다.</small>
          ${!snap.targets?.length?'<p>현재 수신 가능한 작업 세션이 없습니다.</p>':''}
        </div>
        ${snap.targets?.length?`<div class="pj-collab-card">
          <h4>세션 자동 수신</h4>
          <div class="ums">켜면 새 질문과 답장을 작업이 끝난 뒤 해당 AI에 전달합니다. 모델 사용량이 발생하며 세션당 최대 8회입니다. 개별 설정만 사용하면 서버 재시작 또는 작업 변경 시 해제됩니다.</div>
          ${snap.targets.map((t,i)=>`<div class="pj-collab-row">
            <button class="ghost btn-sm" type="button" data-wake="${i}" aria-pressed="${t.enabled}">${t.enabled?'수신 끄기':'수신 켜기'}</button>
            <span>${escapeHtml(t.title)} · ${escapeHtml(t.agent)} · t:${escapeHtml(t.termId)}</span>
            <span role="status">${escapeHtml(t.state||'꺼짐')}</span>
          </div>`).join('')}
        </div>`:''}
        <div class="pj-collab-card">
          <h4>
            <span>실제 대화 연결 그래프 <small class="ums">(실제 전달 기록만 표시)</small></span>
            <span class="badge">${viz.edges?.length || 0} 연결 · ${viz.timeline?.length || 0} 기록</span>
          </h4>
          <div class="pj-collab-graph">${renderGraphSVG(viz)}</div>
          ${viz.timeline?.length ? `<details>
            <summary class="ums">전달 이력 타임라인 (${viz.timeline.length}건)</summary>
            <div class="pj-collab-list" style="margin-top:6px;max-height:180px">
              ${viz.timeline.slice().reverse().map(ev => `
                <div class="pj-collab-meta">
                  <span>${new Date(ev.at).toLocaleTimeString()}</span>
                  ${statusBadge(ev.status)}
                  <span>${escapeHtml(ev.fromAgent || ev.fromSessionId)} → ${escapeHtml(ev.toAgent || ev.toSessionId)}</span>
                  <span>${escapeHtml(ev.subject)}</span>
                </div>
              `).join('')}
            </div>
          </details>` : ''}
        </div>

        <div class="pj-collab-grid">
          <div class="pj-collab-card">
            <h4>
              <span>수신함 · 질문과 답장</span>
              <span class="pj-collab-row">
                <select data-collab-filter-member aria-label="수신자 필터" class="btn-sm">
                  <option value="">전체 참여자</option>
                  ${members.map(m => `<option value="${escapeHtml(m.sessionId)}"${activeState.selectedRecipient === m.sessionId ? ' selected' : ''}>${escapeHtml(memberLabel(m))}</option>`).join('')}
                </select>
                <select data-collab-filter-status aria-label="상태 필터" class="btn-sm">
                  <option value="all"${activeState.statusFilter === 'all' ? ' selected' : ''}>전체 상태</option>
                  <option value="pending"${activeState.statusFilter === 'pending' ? ' selected' : ''}>대기·보류</option>
                  <option value="done"${activeState.statusFilter === 'done' ? ' selected' : ''}>완료·중단</option>
                </select>
              </span>
            </h4>
            <div class="pj-collab-list">
              ${filteredMessages.length ? filteredMessages.map(m => `
                <div class="pj-collab-item" data-msg-id="${escapeHtml(m.id)}">
                  <div class="pj-collab-meta">
                    ${statusBadge(m.status)}
                    <span class="badge">${m.kind === 'reply' ? '답장' : '질문'}</span>
                    <span>발신: <b>${escapeHtml(m.from?.agent)}:${escapeHtml(m.from?.role)}</b></span>
                    <span>→ 수신: <b>${escapeHtml(m.to?.agent)}:${escapeHtml(m.to?.role)}</b></span>
                    ${m.round ? `<span>왕복 ${m.round}/${m.maxRounds || 4}</span>` : ''}
                    ${m.delivery?.manualAckRequired ? '<span class="badge warn">수동 확인 필요</span>' : ''}
                  </div>
                  <div class="pj-collab-body"><strong>${m.stale?'[이전 버전] ':''}${m.purpose==='delegate'?'[업무 인수 요청] ':m.purpose==='review'?'[코드 검토] ':''}${escapeHtml(m.subject)}</strong>\n${escapeHtml(m.body)}</div>
                  ${m.holdMessage ? `<div class="ums" style="color:var(--warn, #d97706)">${escapeHtml(m.holdMessage)}</div>` : ''}
                  ${m.kind === 'question' ? `<div class="pj-collab-row">
                    ${m.status==='delivered'&&m.purpose!=='delegate'&&['codex','agy','claude'].includes(m.to?.agent)?`<button type="button" class="ghost btn-sm" data-ai-answer="${escapeHtml(m.id)}">${escapeHtml(m.to.agent)} 별도 AI 답변 요청</button>`:''}
                    ${['delivered', 'manual_ack'].includes(m.status) ? `<button type="button" class="ghost btn-sm" data-collab-ack="${escapeHtml(m.id)}" data-to="${escapeHtml(m.to?.sessionId)}">확인·착수</button>` : ''}
                    ${['delivered', 'manual_ack', 'in_progress'].includes(m.status) ? `<button type="button" class="primary btn-sm" data-collab-open-reply="${escapeHtml(m.id)}">답장</button>` : ''}
                    ${['delivered', 'manual_ack', 'in_progress', 'held'].includes(m.status) ? `<button type="button" class="ghost btn-sm" data-collab-stop="${escapeHtml(m.threadId)}">자동 왕복 중단</button>` : ''}
                    ${m.status === 'held' ? `<button type="button" class="ghost btn-sm" data-collab-resume="${escapeHtml(m.threadId)}">보류 해제</button>` : ''}
                  </div>` : ''}
                  ${activeState.replyingId === m.id ? `
                    <form class="pj-collab-form" data-collab-reply-form="${escapeHtml(m.id)}" data-from="${escapeHtml(m.to?.sessionId)}">
                      <textarea name="body" rows="2" placeholder="확인한 코드 위치와 답변을 입력하세요" required></textarea>
                      <div class="pj-collab-row">
                        <select name="resolution">
                          <option value="answered">${m.purpose==='delegate'?'담당 인수 및 답장':'답변 완료'}</option>
                          <option value="rejected">요청 거절</option>
                        </select>
                        <button type="submit" class="primary btn-sm">답장 전송</button>
                        <button type="button" class="ghost btn-sm" data-collab-cancel-reply>취소</button>
                      </div>
                    </form>
                  ` : ''}
                </div>
              `).join('') : '<div class="empty">표시할 질문·답장 내역이 없습니다.</div>'}
            </div>
            <form class="pj-collab-form" data-collab-ask-form>
              <div class="pj-collab-row">
                <select name="from" aria-label="발신 참여자" required><option value="">발신자 선택</option>${memberOptions}</select>
                <select name="to" aria-label="수신 참여자" required><option value="">수신자 선택</option>${memberOptions}</select>
              </div>
              <div class="pj-collab-row">
                <select name="purpose" aria-label="요청 유형"><option value="question">질문</option><option value="review">코드 검토 요청</option><option value="delegate">담당 재위임</option></select>
                <select name="taskId" aria-label="관련 작업"><option value="">관련 작업 선택</option>${taskOptions}</select>
              </div>
              <div class="pj-collab-row">
                <input name="subject" placeholder="질문 제목" />
                <input name="maxRounds" type="number" min="1" max="12" value="4" style="max-width:90px" title="최대 왕복 수" />
              </div>
              <textarea name="body" rows="2" placeholder="같은 프로젝트 참여자에게 질문할 내용" required></textarea>
              <div class="pj-collab-row">
                <button type="submit" class="primary btn-sm" ${members.length < 1 ? 'disabled' : ''}>프로젝트 수신함으로 질문 보내기</button>
              </div>
            </form>
          </div>

          <div class="pj-collab-card">
            <h4><span>팀 공지 <small class="ums">(답장 불필요)</small></span><span class="badge">${notices.length}</span></h4>
            <div class="pj-collab-list" style="max-height:190px">
              ${notices.length ? notices.slice().reverse().map(n => `
                <div class="pj-collab-item">
                  <div class="pj-collab-meta">
                    <span class="badge ${n.severity === 'urgent' ? 'lim' : n.severity === 'warn' ? 'warn' : ''}">${escapeHtml(n.severity || 'info')}</span>
                    <span>${escapeHtml(n.from?.agent || 'user')}</span>
                    <span>${n.requiresReply ? '답장 필요' : '답장 불필요'}</span>
                    <span>${new Date(n.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <div class="pj-collab-body"><strong>${escapeHtml(n.title)}</strong> — ${escapeHtml(n.body)}</div>
                </div>
              `).join('') : '<div class="empty">등록된 팀 공지가 없습니다.</div>'}
            </div>
            <form class="pj-collab-form" data-collab-notice-form>
              <div class="pj-collab-row">
                <input name="title" placeholder="공지 제목" />
                <select name="severity" style="max-width:110px">
                  <option value="info">안내</option>
                  <option value="warn">주의</option>
                  <option value="urgent">긴급</option>
                </select>
              </div>
              <textarea name="body" rows="2" placeholder="팀 전체에 알릴 공지 내용" required></textarea>
              <button type="submit" class="ghost btn-sm">공지 등록</button>
            </form>

            <h4 style="margin-top:6px"><span>작업 담당 선택 · 반납</span></h4>
            <div class="pj-collab-list" style="max-height:180px">
              ${(project.tasks || []).length ? (project.tasks || []).map(t => {
                const cl = claims[t.id], slot = snap.taskBoard?.tasks?.[t.id];
                return `<div class="pj-collab-item">
                  <div class="pj-collab-row" style="justify-content:space-between">
                    <span><b>${escapeHtml(t.title)}</b></span>
                    ${scopeWarnings(slot)}
                    ${cl ? `<span class="badge ok">담당: ${escapeHtml(cl.agent)} (${escapeHtml(String(cl.sessionId).slice(0, 10))})</span>` : '<span class="badge">미배정</span>'}
                  </div>
                  <div class="pj-collab-row">
                    ${!cl&&t.stage!=='planned'?'<span class="ums">계획 단계에서 선택 가능</span>':cl
                      ? `<button type="button" class="ghost btn-sm" data-collab-release="${escapeHtml(t.id)}">담당 반납 (해제)</button>`
                      : `<select data-collab-claim-select="${escapeHtml(t.id)}" class="btn-sm" aria-label="${escapeHtml(t.title)} 담당자 선택"><option value="">담당자 선택</option>${memberOptions}</select>
                         <button type="button" class="primary btn-sm" data-collab-claim="${escapeHtml(t.id)}" ${slot?.blocked ? 'disabled' : ''}>작업 선택</button>`}
                  </div>
                </div>`;
              }).join('') : '<div class="empty">프로젝트 작업이 없습니다.</div>'}
            </div>
          </div>
        </div>

        <div class="pj-collab-grid">
          <div class="pj-collab-card">
            <h4><span>상태 구독 <small class="ums">(턴 종료 vs 검증 성공 분리)</small></span><span class="badge">${subs.length}</span></h4>
            <div class="pj-collab-list" style="max-height:180px">
              ${subs.length ? subs.slice().reverse().map(s => `
                <div class="pj-collab-item">
                  <div class="pj-collab-meta">
                    <span class="badge ${s.status === 'triggered' ? 'ok' : s.status === 'cancelled' ? 'lim' : 'active'}">${escapeHtml(s.status)}</span>
                    <span>${escapeHtml(EVENT_LABELS[s.eventType] || s.eventType)}</span>
                    <span>구독자: ${escapeHtml(s.subscriberAgent)}</span>
                    <span>${s.targetRevision==null?'다음 이벤트':'기준 rev '+Number(s.targetRevision)}</span>
                  </div>
                </div>
              `).join('') : '<div class="empty">등록된 상태 구독이 없습니다.</div>'}
            </div>
            <form class="pj-collab-form" data-collab-sub-form>
              <div class="pj-collab-row">
                <select name="sessionId" required><option value="">구독자 선택</option>${memberOptions}</select>
                <select name="eventType">
                  <option value="verification_passed">검증 성공</option>
                  <option value="verification_failed">검증 실패</option>
                  <option value="review_rejected">검토 반려</option>
                  <option value="review_approved">검토 승인</option>
                  <option value="question_answered">질문 답변 완료</option>
                  <option value="turn_finished">턴 종료</option>
                </select>
                <select name="targetTaskId"><option value="">전체 작업</option>${taskOptions}</select>
              </div>
              <button type="submit" class="ghost btn-sm">상태 구독 등록</button>
            </form>
          </div>

          <div class="pj-collab-card">
            <h4><span>공동 검토 · 근거 · 합의 · 쟁점</span><span class="badge">${reviews.length}</span></h4>
            <div class="pj-collab-list" style="max-height:220px">
              ${reviews.length ? reviews.slice().reverse().map(r => `
                <div class="pj-collab-item">
                  <div class="pj-collab-meta">
                    <span class="badge ${r.status === 'decided' ? 'ok' : r.status === 'escalated' ? 'warn' : ''}">${escapeHtml(r.status)}</span>
                    <strong>${escapeHtml(r.title)}</strong>
                  </div>
                  <div class="ums">근거 ${r.evidence?.length || 0} · 합의 ${r.agreements?.length || 0} · 미해결 쟁점 ${(r.openIssues || []).filter(i => i.status === 'open').length}</div>
                  ${r.evidence?.map(e => `<div class="pj-collab-body">• [근거] ${escapeHtml(e.summary)} ${e.ref ? `<code>${escapeHtml(e.ref)}</code>` : ''}</div>`).join('') || ''}
                  ${r.agreements?.map(a => `<div class="pj-collab-body">• [합의] ${escapeHtml(a.summary)}</div>`).join('') || ''}
                  ${r.openIssues?.map(i => `<div class="pj-collab-body">• [쟁점:${escapeHtml(i.status)}] ${escapeHtml(i.summary)}</div>`).join('') || ''}
                  ${r.finalDecider ? `<div class="ums">최종 결정자: <b>${escapeHtml(r.finalDecider.name || r.finalDecider.agent || r.finalDecider.sessionId)}</b> — ${escapeHtml(r.finalDecider.decision)}</div>` : ''}
                </div>
              `).join('') : '<div class="empty">등록된 공동 검토가 없습니다.</div>'}
            </div>
            ${live.length>=2?`<form class="pj-collab-form" data-live-meeting>
              <h4>작업 세션 회의</h4>
              <small>검토자가 현재 대화 맥락에서 답하고 정리자가 공동 검토에 기록합니다. 모델 사용량이 발생합니다.</small>
              <label>정리자 <select name="lead" required>${live.join('')}</select></label>
              <label>검토자 <select name="peer" required><option value="">선택</option>${live.join('')}</select></label>
              <textarea name="topic" required maxlength="2400" placeholder="두 세션이 검토할 안건" aria-label="작업 세션 회의 안건"></textarea>
              <button class="primary btn-sm">세션 회의 요청</button>
            </form>`:'<small>작업 세션 회의는 자동 수신이 가능한 세션이 2개 이상일 때 열립니다.</small>'}
            <form class="pj-collab-form" data-meeting>
              <h4>AI 회의실 ${snap.meetingArmed?'· 다음 반려 대기 중':''}</h4>
              <label><input type="checkbox" name="onReject"> 다음 검토 반려 시 1회 자동 회의</label>
              <small>자동 회의에는 작업 제목과 반려 사유도 공유됩니다. 서버 재시작 시 해제됩니다.</small>
              <div class="ums">안건과 앞선 의견을 선택한 AI에 전송합니다. 제안 → 반론 → 정리 순서로 최대 3회 호출하며 사용량이 발생합니다.</div>
              <textarea name="topic" placeholder="함께 검토할 안건" maxlength="2400" required></textarea>
              <div class="pj-collab-row">
              ${['codex','claude','agy'].map(a=>`<label><input type="checkbox" name="agent" value="${a}" ${a!=='agy'?'checked':''}> ${a}</label>`).join('')}
              <button class="primary btn-sm">회의 요청</button><button type="button" class="ghost btn-sm" data-end-meeting>추가 호출 중지</button>
              </div>
            </form>
            <form class="pj-collab-form" data-collab-review-form>
              <div class="pj-collab-row">
                <input name="title" placeholder="공동 검토 제목" required />
                <input name="evidence" placeholder="근거 요약" />
              </div>
              <div class="pj-collab-row">
                <input name="agreement" placeholder="합의 사항" />
                <input name="issue" placeholder="미해결 쟁점" />
              </div>
              <div class="pj-collab-row">
                <input name="decider" placeholder="최종 결정자 (선택)" />
                <input name="decision" placeholder="최종 결정 내용 (선택)" />
              </div>
              <button type="submit" class="ghost btn-sm">공동 검토 기록 저장</button>
            </form>
          </div>
        </div>
      </div>
    `;

    bindEvents(project);
  }

  function bindEvents(project) {
    const root = activeState.container;
    if (!root) return;

    async function discuss(body){
      try{
        const response=await collabApi('/api/projects/'+encodeURIComponent(project.id)+'/collab/dialogue','POST',body);
        toast(response.queued?'세션 회의 요청을 수신함에 등록했습니다.':response.armed?'다음 반려 시 한 번만 회의합니다.':body.stop?'추가 호출 중지 요청을 보냈습니다.':response.stopped?'회의가 중단됐습니다.':'AI 답변을 저장했습니다.');
        await loadAndRender(project);
      }catch(err){toast(err.message,4000,'danger');}
    }
    const toggle=root.querySelector('[data-team-wake]');
    const recovery=root.querySelector('[data-team-recover]');
    for(const button of [toggle,recovery].filter(Boolean))button.onclick=async()=>{
      const restore=button===recovery;
      const enabled=!(restore?activeState.snapshot.recoveryEnabled:activeState.snapshot.teamEnabled);
      if(enabled&&!confirm(restore?'비정상 종료 후 기존 대화에서 작업을 한 번 재개하고 미착수 선점을 자동 배정으로 돌릴까요? 서버 재시작 후에도 적용되며 모델 사용량이 발생합니다.':'현재 및 향후 작업 세션의 자동 수신을 허용할까요? 재시작 후에도 유지되며 작업 세션당 최대 8회 모델 사용량이 발생합니다. 자동 진행 시 완료자의 미착수 선점은 반납됩니다.'))return;
      button.disabled=true;
      try{
        await collabApi('/api/projects/'+encodeURIComponent(project.id)+'/collab/wake','POST',{scope:restore?'recovery':'project',enabled});
        await loadAndRender(project);
      }catch(err){button.disabled=false;toast(err.message,4000,'danger');}
    };
    root.querySelector('[data-live-meeting]')?.addEventListener('submit',e=>{
      e.preventDefault();
      const data=new FormData(e.target);
      const sessions=['lead','peer'].map(k=>{
        const {termId,taskId,sessionId}=activeState.snapshot.targets[Number(data.get(k))];
        return {termId,taskId,sessionId};
      });
      if(sessions[0].sessionId===sessions[1].sessionId)return toast('서로 다른 세션을 선택하세요.');
      void discuss({sessions,topic:data.get('topic')});
    });
    for(const btn of root.querySelectorAll('[data-wake]')){
      const t=activeState.snapshot.targets[Number(btn.dataset.wake)];
      btn.onclick=async()=>{
        if(!t.enabled&&!confirm(t.title+' 세션이 새 질문과 답장에 자동으로 반응하도록 허용할까요? 모델 사용량이 발생합니다.'))return;
        btn.disabled=true;
        try{
          await collabApi('/api/projects/'+encodeURIComponent(project.id)+'/collab/wake','POST',{
            sessionId:t.sessionId,termId:t.termId,taskId:t.taskId,enabled:!t.enabled
          });
          await loadAndRender(project);
        }catch(err){btn.disabled=false;toast(err.message,4000,'danger');}
      };
    }
    root.querySelector('[data-meeting]').onsubmit=e=>{
      e.preventDefault();
      const data=new FormData(e.target);
      void discuss({onReject:data.has('onReject'),topic:data.get('topic'),agents:data.getAll('agent')});
    };
    root.querySelector('[data-end-meeting]').onclick=()=>discuss({stop:true});
    for(const btn of root.querySelectorAll('[data-ai-answer]'))btn.onclick=()=>{
      if(confirm('질문 본문을 별도 AI에 전송해 답변을 받습니다. 사용량이 발생합니다. 진행할까요?'))void discuss({questionId:btn.dataset.aiAnswer});
    };
    root.querySelector('[data-collab-refresh]')?.addEventListener('click', () => void loadAndRender(project));
    root.querySelector('[data-collab-filter-member]')?.addEventListener('change', (e) => {
      activeState.selectedRecipient = e.target.value;
      renderUI(project, activeState.snapshot);
    });
    root.querySelector('[data-collab-filter-status]')?.addEventListener('change', (e) => {
      activeState.statusFilter = e.target.value;
      renderUI(project, activeState.snapshot);
    });

    root.querySelectorAll('[data-collab-ack]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/questions/${encodeURIComponent(btn.dataset.collabAck)}/ack`, 'POST', { sessionId: btn.dataset.to });
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelectorAll('[data-collab-open-reply]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeState.replyingId = btn.dataset.collabOpenReply;
        renderUI(project, activeState.snapshot);
      });
    });

    root.querySelector('[data-collab-cancel-reply]')?.addEventListener('click', () => {
      activeState.replyingId = '';
      renderUI(project, activeState.snapshot);
    });

    root.querySelectorAll('[data-collab-reply-form]').forEach(form => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/questions/${encodeURIComponent(form.dataset.collabReplyForm)}/reply`, 'POST', {
            from: { sessionId: form.dataset.from },
            body: fd.get('body'),
            resolution: fd.get('resolution'), accept:fd.get('resolution')==='answered',
          });
          activeState.replyingId = '';
          toast('답장을 연결했습니다.');
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelectorAll('[data-collab-stop]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/threads/${encodeURIComponent(btn.dataset.collabStop)}/stop`, 'POST', {});
          toast('자동 왕복을 중단했습니다.');
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelectorAll('[data-collab-resume]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/threads/${encodeURIComponent(btn.dataset.collabResume)}/resume`, 'POST', { extraRounds: 2 });
          toast('보류를 해제했습니다.');
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelector('[data-collab-ask-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/questions`, 'POST', {
          from: { sessionId: fd.get('from') },
          to: { sessionId: fd.get('to') },
          subject: fd.get('subject'), purpose:fd.get('purpose'), taskId:fd.get('taskId'),
          idempotencyKey:e.target.dataset.requestId ||= crypto.randomUUID(),
          body: fd.get('body'),
          maxRounds: Number(fd.get('maxRounds') || 4),
        });
        toast('프로젝트 수신함으로 질문을 전달했습니다.');
        await loadAndRender(project);
      } catch (err) { toast(err.message, 4000, 'danger'); }
    });

    root.querySelector('[data-collab-notice-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/notices`, 'POST', {
          title: fd.get('title'),
          body: fd.get('body'),
          severity: fd.get('severity'),
          requiresReply: false,
        });
        toast('팀 공지를 등록했습니다.');
        await loadAndRender(project);
      } catch (err) { toast(err.message, 4000, 'danger'); }
    });

    const board = activeState.snapshot?.taskBoard;
    const version = id => board ? {expectedRevision:board.tasks[id]?.revision,projectRevision:board.projectRevision} : {};
    root.querySelectorAll('[data-collab-claim]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const taskId = btn.dataset.collabClaim;
        const sel = root.querySelector(`[data-collab-claim-select="${CSS.escape(taskId)}"]`);
        const sessionId = sel?.value;
        if (!sessionId) return toast('담당자를 선택하세요.', 3000, 'warn');
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/tasks/${encodeURIComponent(taskId)}/claim`, 'POST', { sessionId, ...version(taskId) });
          toast('작업을 선택했습니다.');
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelectorAll('[data-collab-release]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/tasks/${encodeURIComponent(btn.dataset.collabRelease)}/release`, 'POST', { force: true, ...version(btn.dataset.collabRelease) });
          toast('담당을 반납했습니다.');
          await loadAndRender(project);
        } catch (err) { toast(err.message, 4000, 'danger'); }
      });
    });

    root.querySelector('[data-collab-sub-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/subscriptions`, 'POST', {
          sessionId: fd.get('sessionId'),
          eventType: fd.get('eventType'),
          targetTaskId: fd.get('targetTaskId'),
          nextEvent:true,
        });
        toast('상태 구독을 등록했습니다.');
        await loadAndRender(project);
      } catch (err) { toast(err.message, 4000, 'danger'); }
    });

    root.querySelector('[data-collab-review-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab/reviews`, 'POST', {
          title: fd.get('title'),
          ...(fd.get('evidence') && { addEvidence: { summary: fd.get('evidence') } }),
          ...(fd.get('agreement') && { addAgreement: { summary: fd.get('agreement') } }),
          ...(fd.get('issue') && { addIssue: { summary: fd.get('issue') } }),
          ...(fd.get('decider') && { finalDecider: { name: fd.get('decider'), decision: fd.get('decision') || '' } }),
        });
        toast('공동 검토를 저장했습니다.');
        await loadAndRender(project);
      } catch (err) { toast(err.message, 4000, 'danger'); }
    });
  }

  async function loadAndRender(project) {
    const view=activeState.container;
    if(!view?.isConnected||project.id!==activeState.projectId)return;
    const request=activeState.request=Symbol();
    const current=()=>request===activeState.request&&view.isConnected&&view===activeState.container;
    try {
      const snap = await collabApi(`/api/projects/${encodeURIComponent(project.id)}/collab`);
      if(!current())return;
      activeState.snapshot = snap;
      activeState.lastUpdatedAt = Date.now();
      renderUI(project, snap);
    } catch (err) {
      if(!current())return;
      activeState.container.innerHTML = `<div class="empty">협업 상태를 불러오지 못했습니다: ${escapeHtml(err.message)}</div>`;
    }
  }

  window.ProjectCollabUI = {
    render(project, container) {
      activeState.projectId = project.id;
      clearTimeout(activeState.refreshTimer);
      activeState.replyingId=activeState.selectedRecipient='';
      activeState.statusFilter='all';
      const scope=document.createElement('section');
      container.replaceChildren(scope);
      container=activeState.container=scope;
      container.addEventListener('input',()=>{container.dataset.editing='1';});
      activeState.project = project;
      container.innerHTML = '<div class="empty">협업 상태를 불러오는 중…</div>';
      void loadAndRender(project);
    },
    refreshIfOpen(event) {
      if (!activeState.container || !document.body.contains(activeState.container)) return;
      if (event?.projectId && event.projectId !== activeState.projectId) return;
      clearTimeout(activeState.refreshTimer);
      activeState.refreshTimer = setTimeout(() => {
        const view=activeState.container;
        if(view.dataset.editing || view.contains(document.activeElement)){
          const btn=view.querySelector('[data-collab-refresh]');
          if(btn)btn.textContent='새 소식 확인';
          return;
        }
        if (activeState.project) void loadAndRender(activeState.project);
      }, 120);
    },
  };
})();
