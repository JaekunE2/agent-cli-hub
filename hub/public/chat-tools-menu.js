'use strict';

window.HUB_TOOLS_MENU = (() => {
  const DROP_RE = /채팅\s*미니맵|chat\s*minimap/i;

  const CATEGORIES = [
    {
      heading: '전송',
      match: [
        ['now', /현재\s*작업에\s*반영/, '진행 중인 작업에 즉시 지시를 추가 반영합니다.'],
        ['after', /작업\s*완료\s*후\s*실행/, '현재 작업이 끝나면 다음 요청으로 자동 실행합니다.'],
        ['delivery', /전송\s*방식/, '현재 세션의 다음 요청 전송 방식을 안내합니다.'],
        ['outbox', /전송\s*대기|연결\s*후\s*자동\s*전송/, '대기 중인 전송 요청을 확인하고 관리합니다.'],
        ['voice', /음성\s*입력|마이크/, '마이크로 음성을 입력해 프롬프트에 받아씁니다.'],
        ['settings', /실행\s*설정/, '계정·모델·추론 강도 등 실행 옵션을 엽니다.'],
        ['collaborate', /AI\s*협업/, '협업할 보조 AI 구성을 선택합니다.'],
      ],
    },
    {
      heading: '진행 · 점검',
      match: [
        ['recap', /최근\s*작업\s*요약/, '최근 실행된 작업 내역과 상태를 빠르게 봅니다.'],
        ['terminal', /터미널\s*조작/, '실행 중인 터미널에 키 입력·제어를 보냅니다.'],
        ['trace', /전송\s*원인\s*추적/, '전송 실패 또는 지연 원인을 진단합니다.'],
        ['preview', /새\s*화면\s*실행\s*및\s*검증/, '별도 미리보기 화면을 띄워 결과를 검증합니다.'],
        ['review', /교차\s*리뷰/, '다른 AI가 변경 사항을 교차 검토합니다.'],
        ['compare', /여러\s*에이전트로\s*비교/, '동일 요청을 여러 에이전트에 보내 결과를 비교합니다.'],
        ['checklist', /체크리스트|검증\s*항목/, '세션별 점검 항목과 통과 여부를 관리합니다.'],
      ],
    },
    {
      heading: '참조 · 첨부',
      match: [
        ['quote', /선택한\s*텍스트\s*첨부/, '현재 드래그한 텍스트를 인용으로 첨부합니다.'],
        ['capture', /화면\s*영역\s*첨부/, '화면을 캡처해 리뷰 첨부로 추가합니다.'],
        ['groupWiki', /그룹\s*위키/, '이 세션 그룹에 연결된 위키 노트를 엽니다.'],
        ['library', /공용\s*LLM\s*위키/, '공용 지식 문서에서 참고 내용을 불러옵니다.'],
        ['project', /프로젝트\s*상황과\s*영향/, '프로젝트 세션 활동과 변경 영향 범위를 확인합니다.'],
        ['snippets', /프롬프트\s*스니펫/, '자주 쓰는 프롬프트 템플릿을 삽입합니다.'],
      ],
    },
    {
      heading: '정리 · 작업공간',
      match: [
        ['backup', /작업\s*폴더\s*백업/, '현재 작업 폴더의 스냅샷을 백업합니다.'],
        ['branch', /독립\s*브랜치에서\s*새\s*작업/, '새 Git 브랜치·워크트리에서 작업을 분리 시작합니다.'],
      ],
    },
  ];

  function matchItem(toolId, label) {
    for (let ci = 0; ci < CATEGORIES.length; ci++) {
      for (const [key, re, desc] of CATEGORIES[ci].match) {
        if (toolId ? key === toolId : re.test(label)) return { ci, desc };
      }
    }
    return { ci: CATEGORIES.length, desc: '' };
  }

  function build(rawItems) {
    if (!Array.isArray(rawItems) || !rawItems.length) return [];
    const buckets = CATEGORIES.map((cat) => ({ heading: cat.heading, items: [] }));
    const otherBucket = { heading: '기타', items: [] };
    const navLead = [];
    const navTail = [];

    for (const raw of rawItems) {
      if (!raw || raw.divider || raw.heading) continue;
      const label = String(raw.label ?? '').trim();
      if (!label || DROP_RE.test(label)) continue;
      if (raw.toolId === 'back' || /^뒤로\s*가기$/.test(label)) {
        navLead.push(raw);
        continue;
      }
      if (raw.toolId === 'more' || /^더\s*보기$/.test(label)) {
        navTail.push(raw);
        continue;
      }
      const { ci, desc } = matchItem(raw.toolId, label);
      const item = raw.desc ? raw : (desc ? { ...raw, desc } : { ...raw });
      if (ci < buckets.length) buckets[ci].items.push(item);
      else otherBucket.items.push(item);
    }

    const out = [];
    if (navLead.length) {
      out.push(...navLead, { divider: true });
    }
    const groups = [...buckets, otherBucket].filter((g) => g.items.length > 0);
    groups.forEach((g, idx) => {
      if (idx > 0) out.push({ divider: true });
      out.push({ heading: g.heading });
      out.push(...g.items);
    });
    if (navTail.length) {
      if (out.length) out.push({ divider: true });
      out.push(...navTail);
    }
    return out;
  }

  function enhance(menu, items) {
    if (!menu || !(menu instanceof Element) || !Array.isArray(items)) return menu;
    const actionItems = items.filter((it) => it && !it.divider && !it.heading);
    const hasDesc = actionItems.some((it) => typeof it.desc === 'string' && it.desc.trim().length > 0);
    if (!hasDesc) return menu;

    menu.classList.add('mm-has-desc');
    let listWrap = menu.querySelector(':scope > .mm-list');
    if (!listWrap) {
      listWrap = document.createElement('div');
      listWrap.className = 'mm-list';
      while (menu.firstChild) listWrap.appendChild(menu.firstChild);
      menu.appendChild(listWrap);
    }

    let pane = menu.querySelector(':scope > .mm-desc-pane');
    if (!pane) {
      pane = document.createElement('div');
      pane.className = 'mm-desc-pane';
      pane.setAttribute('role', 'status');
      pane.setAttribute('aria-live', 'polite');
      menu.appendChild(pane);
    }

    const titleEl = document.createElement('strong');
    titleEl.className = 'mm-desc-title';
    const bodyEl = document.createElement('span');
    bodyEl.className = 'mm-desc-text';
    pane.replaceChildren(titleEl, bodyEl);

    const buttons = [...listWrap.querySelectorAll('.mm-item')];
    const showFor = (idx) => {
      const it = actionItems[idx];
      if (!it) return;
      const desc = typeof it.desc === 'string' ? it.desc.trim() : '';
      titleEl.textContent = String(it.label ?? '').trim();
      bodyEl.textContent = desc || '항목을 선택해 실행합니다.';
      pane.toggleAttribute('data-empty', !desc);
    };

    buttons.forEach((btn, idx) => {
      const desc = actionItems[idx]?.desc;
      if (typeof desc === 'string' && desc.trim()) {
        btn.setAttribute('data-desc', desc.trim());
      }
      const activate = () => showFor(idx);
      btn.addEventListener('pointerenter', activate);
      btn.addEventListener('focusin', activate);
    });

    const activeIdx = buttons.indexOf(document.activeElement);
    const firstDescIdx = actionItems.findIndex((it) => typeof it.desc === 'string' && it.desc.trim());
    showFor(activeIdx >= 0 ? activeIdx : (firstDescIdx >= 0 ? firstDescIdx : 0));

    // Keep widened menu inside viewport without stealing focus or altering draft.
    const rect = menu.getBoundingClientRect();
    const maxRight = window.innerWidth - 8;
    const maxBottom = window.innerHeight - 8;
    if (rect.width > 0 && rect.right > maxRight) {
      const nextLeft = Math.max(8, maxRight - rect.width);
      menu.style.left = `${Math.round(nextLeft)}px`;
    }
    if (rect.height > 0 && rect.bottom > maxBottom) {
      const nextTop = Math.max(8, maxBottom - rect.height);
      menu.style.top = `${Math.round(nextTop)}px`;
    }
    return menu;
  }

  function attachmentButton() {
    return `<button type="button" class="ghost icon-btn btn-sm filebtn" aria-label="첨부" aria-haspopup="menu" title="파일 · 폴더 · 이미지 첨부">${ICO.clip}</button><input type="file" class="fpick" aria-label="파일 첨부" multiple hidden>`;
  }

  // Leave one of the Hub's four upload slots available for other actions.
  const uploads = [null, null, null];
  function upload(file, cwd, progress) {
    const next = Promise.resolve(uploads.shift()).then(() => uploadChatFile(file, cwd, progress));
    uploads.push(next.catch(() => {}));
    return next;
  }

  function bindAttachments(root, cwd, current) {
    const button = root.querySelector('button.filebtn');
    const input = root.querySelector('.fpick');
    let target;
    input.onchange = () => {
      const files = Array.from(input.files);
      input.value = '';
      (target || current()).addFiles(files, [], null, upload);
      target = null;
    };
    input.oncancel = () => { target = null; };
    function choose(accept) {
      target = current();
      input.accept = accept;
      input.click();
    }
    button.onclick = () => openMoreMenu(button, [
      { label:'파일 업로드', icon:ICO.upload, onClick:() => choose('') },
      { label:'이미지 업로드', icon:ICO.eye, onClick:() => choose('image/*') },
      { label:'Hub 폴더 연결', icon:ICO.folder, onClick:() => {
        const draft = current();
        openFolderPickerDialog(cwd || '', path => {
          if (path) draft.addPaths([{path, isDir:true}]);
        });
      }},
    ]);
  }

  return { build, enhance, attachmentButton, bindAttachments };
})();
