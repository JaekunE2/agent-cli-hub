const workspaceRegistry = '/api/trusted-folders';
let workspacePanel;

async function workspaceRequest(path, options) {
  const result = await api(path, options);
  if (!result.error) return result;
  const labels = {
    INVALID_FOLDER: '서버의 기존 로컬 폴더 경로를 입력하세요.',
    REVISION_CONFLICT: '다른 곳에서 설정을 변경했습니다. 새로고침 후 다시 시도하세요.',
    FOLDER_EXISTS: '이미 등록된 신뢰 폴더입니다.',
    FOLDER_CHANGED: '폴더가 변경됐습니다. 해제 후 다시 등록하세요.',
    LOCAL_REQUIRED: '이 PC에서 허브를 열어 폴더를 관리하세요.',
    SESSION_READ_ONLY: '읽기 전용 세션입니다.',
    SESSION_NOT_FOUND: '이 세션을 찾을 수 없습니다.',
    SESSION_AMBIGUOUS: '연결된 세션이 여러 개라 편집할 수 없습니다.',
  };
  throw new Error(labels[result.code] || result.error);
}

// Git and Floorplan read the same session binding. Pending launch changes cannot
// silently retarget a live terminal, and relay clients only receive server aliases.
async function sessionWorkspace(item,term=false,key='') {
  if (!localFolderUI() || window.HUB_RELAY_NATIVE || item?.remoteRun) return {refs:[]};
  const project = term ? projectOfTerm(item) : projectOfSession(item?.sessionId);
  const context = item?.folderContext;
  const native = ['claude','codex','agy','cursor'].includes(item?.agent);
  key ||= context?.sessionKey || (term || native ? folderTarget(item,term)?.key : '');
  let saved;
  if (key) {
    try { saved = await workspaceRequest(folderEndpoint(key)); } catch {}
  }
  const refs = Array.isArray(saved?.referenceDirs) ? saved.referenceDirs.filter(Boolean) : [];
  const primary = saved ? (saved.managed && saved.trustSummary?.primary?.state==='trusted' && saved.primaryCwd)
    : context?.trustState==='trusted' && context.primaryCwd;
  const applied = term && item?.exited===null && context?.hasPendingChanges;
  return {primary:item?.projectRoot || project?.cwd || item?.primaryCwd ||
    (applied ? saved?.applied?.primaryCwd || item.cwd : primary) || '', refs};
}

function workspaceChanged() {
  return Promise.all([refreshOverview(), refreshRecent()]);
}

// Ask only when AGY reports several roots and the CLI did not identify a primary.
async function ensureAgyWorkspace(session) {
  const dirs = session?.observedDirs;
  if (!localFolderUI() || session?.agent !== 'agy' || session.ideOnly || session.cwd || !Array.isArray(dirs) || dirs.length < 2) return;
  const endpoint = folderEndpoint(folderTarget(session).key);
  const saved = await workspaceRequest(endpoint);
  if (saved.primaryCwd || !saved.editable) return saved.primaryCwd;
  const primaryCwd = await new Promise(resolve => {
    const drawer = openDrawer({
      title: '이전 대화의 작업 폴더 선택', width: 520, focus: true,
      bodyHTML: '<p>Antigravity에 여러 폴더가 기록되어 있습니다. 이 대화에 사용할 기본 폴더를 선택하면 다음에도 같은 위치에서 엽니다.</p>' +
        dirs.map((path,i)=>'<button type="button" data-agy-root="'+i+'" style="white-space:normal;overflow-wrap:anywhere;text-align:left">'+esc(path)+'</button>').join(''),
      footerHTML: '<button data-drw-close>취소</button>', onClose: () => resolve(null)
    });
    drawer.querySelectorAll('[data-agy-root]').forEach(b => b.onclick = () => {
      resolve(dirs[Number(b.dataset.agyRoot)]);
      drawer.close();
    });
  });
  if (!primaryCwd) throw new Error('작업 폴더 선택을 취소했습니다.');
  await workspaceRequest(endpoint, {method:'PUT',body:{revision:saved.revision,primaryCwd,referenceDirs:saved.referenceDirs}});
  await workspaceChanged();
  return primaryCwd;
}

function closeWorkspacePanel() { workspacePanel?.close(); }

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-workspace-folder]');
  if (!button) return;
  event.stopPropagation();
  void openWorkspacePanel(button);
}, true);

async function openWorkspacePanel(button) {
  closeWorkspacePanel();
  const { workspaceFolder: key, folderPrimary, folderReadOnly } = button.dataset;
  const request = new AbortController();
  const drawer = workspacePanel = openDrawer({ title: '세션 폴더', width: 500, focus: true,
    bodyHTML: `<p role="alert" data-folder-error></p><div data-folder-detail></div><div data-folder-editor></div>`,
    onClose() { request.abort(); workspacePanel = null; } });
  const detail = $('[data-folder-detail]', drawer);
  const error = $('[data-folder-error]', drawer);
  let busy = false;
  async function run(control, action) {
    if (busy) return;
    busy = control.disabled = true;
    error.textContent = '';
    try { await action(); }
    catch (err) { if (!request.signal.aborted) error.textContent = err.message; }
    finally { busy = control.disabled = false; }
  }
  const endpoint = folderEndpoint(key);
  const load = () => workspaceRequest(endpoint, { signal: request.signal });
  function show(folders) {
    if (request.signal.aborted) return;
    // Older relay servers can return local details to a remote viewer.
    if (!localFolderUI() && folders.trustSummary) {
      folders = {referenceCount:folders.referenceDirs?.length, trustState:folders.trustSummary.state};
    }
    const editable = localFolderUI() && folderReadOnly !== 'true' && folders.editable;
    paintWorkspaceDetail(detail, folders, editable);
    drawer.classList.toggle('folder-summary', !editable);
    if (!editable) {
      const back = document.createElement('button');
      back.className = 'ghost';
      back.textContent = '세션으로 돌아가기';
      back.onclick = drawer.close;
      detail.append(back);
      return;
    }
    workspaceFolderEditor($('[data-folder-editor]', drawer), folders, run, async (body) => {
      show(await workspaceRequest(endpoint, { method: 'PUT', body }));
      await workspaceChanged();
    });
  }
  detail.onclick = (event) => {
    const trust = event.target.closest('[data-approve-folder]');
    if (!trust) return;
    void run(trust.closest('fieldset'), async () => {
      const { revision } = await workspaceRequest(workspaceRegistry, { signal: request.signal });
      if (request.signal.aborted) return;
      await workspaceRequest(workspaceRegistry, { method: 'POST',
        body: { path: trust.dataset.approveFolder, revision, includeDescendants: false } });
      const refreshed = workspaceChanged();
      if (!request.signal.aborted) paintWorkspaceDetail(detail, await load(), true);
      await refreshed;
    });
  };
  detail.textContent = '폴더 정보를 불러오는 중…';
  await run(detail, async () => {
    if (key) show(await load());
    else show({ primaryCwd: folderPrimary, referenceDirs: [], trustSummary: { state: 'unknown', refs: [] } });
  });
  if (error.textContent) detail.textContent = '';
}
