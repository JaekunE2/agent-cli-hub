// ---------- Hub Settings Backup & Migration UI ----------
'use strict';

(function () {
  function openSettingsBackupDrawer() {
    const d = openDrawer({
      title: '설정 백업 · PC 간 마이그레이션',
      width: 520,
      focus: true,
      bodyHTML: `<div data-bk-root style="display:flex;flex-direction:column;gap:12px">
        <div class="ums">프로젝트 위키는 각 위키의 문서 목록에서 따로 백업하고 복원합니다. UI 설정·세션 그룹·프롬프트 스니펫·플레이북(SKILL.md)을 단일 JSON으로 백업/복원합니다. <b>토큰·API 키·웹훅 시크릿·대화 기록은 포함되지 않습니다.</b></div>
        <section class="pg-card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong>1. 현재 설정 내보내기</strong>
          <button type="button" class="primary btn-sm" data-bk-export>JSON 백업 다운로드</button>
        </section>
        <section class="pg-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">
          <strong>2. 백업 파일 가져오기</strong>
          <input type="file" accept=".json,application/json" data-bk-file aria-label="백업 JSON 파일 선택">
          <div data-bk-preview class="ums" hidden></div>
          <div class="row" style="justify-content:flex-end;gap:6px">
            <button type="button" class="primary btn-sm" data-bk-apply disabled>가져오기 적용</button>
          </div>
        </section>
        <div data-bk-status role="status" class="ums"></div>
      </div>`,
    });

    const root = $('[data-bk-root]', d);
    const fileInp = $('[data-bk-file]', root);
    const previewEl = $('[data-bk-preview]', root);
    const applyBtn = $('[data-bk-apply]', root);
    const statusEl = $('[data-bk-status]', root);
    let parsedBundle = null;

    fileInp.onchange = async () => {
      parsedBundle = null;
      applyBtn.disabled = true;
      previewEl.hidden = true;
      const f = fileInp.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        const json = JSON.parse(text);
        const res = await api('/api/system/backup/import', {
          method: 'POST', requireOk: true, body: { bundle: json, dryRun: true },
        });
        parsedBundle = json;
        const s = res.summary || {};
        previewEl.hidden = false;
        previewEl.textContent = `검증 통과: UI 설정 ${s.uiPrefsKeys || 0}키 · 그룹 ${s.groupsCount || 0}개 · 스니펫 ${s.snippetsCount || 0}개 · 플레이북 ${s.playbooksCount || 0}개`;
        applyBtn.disabled = false;
      } catch (err) {
        statusEl.textContent = err.message || '백업 파일을 읽을 수 없습니다.';
      }
    };

    root.onclick = async (ev) => {
      if (ev.target.closest('[data-bk-export]')) {
        const url = typeof hubAuthUrl === 'function' ? hubAuthUrl('/api/system/backup/export') : '/api/system/backup/export';
        const a = document.createElement('a');
        a.href = url;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast('설정 백업 JSON 다운로드를 시작했습니다.');
        return;
      }
      if (ev.target.closest('[data-bk-apply]') && parsedBundle) {
        applyBtn.disabled = true;
        try {
          const res = await api('/api/system/backup/import', {
            method: 'POST', requireOk: true, body: { bundle: parsedBundle, dryRun: false },
          });
          const s = res.summary || {};
          statusEl.textContent = `가져오기 완료: UI 설정 ${s.uiPrefsKeys || 0}키 · 그룹 ${s.groupsCount || 0}개 · 스니펫 ${s.snippetsCount || 0}개 · 플레이북 ${s.playbooksCount || 0}개`;
          toast('설정을 복원했습니다. 화면을 새로고침하면 모두 반영됩니다.');
          parsedBundle = null;
        } catch (err) {
          statusEl.textContent = err.message || '복원 실패';
          applyBtn.disabled = false;
        }
      }
    };
  }

  window.openSettingsBackupDrawer = openSettingsBackupDrawer;
})();
