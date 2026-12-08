'use strict';

const table = document.getElementById('vaultDataTable');
const rows = document.getElementById('vaultDataRows');
const status = document.getElementById('vaultDataStatus');
const refresh = document.getElementById('vaultDataRefresh');

function noteRow(note) {
  const row = document.createElement('tr');
  const heading = document.createElement('th');
  heading.scope = 'row';
  const link = document.createElement('a');
  const url = new URL('./', location.href);
  url.searchParams.set('note', note.filename);
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = note.title;
  heading.append(link);
  row.append(heading);
  const info = row.insertCell();
  info.append(note.date || '날짜 없음', document.createElement('br'), note.duration || '길이 없음');
  const saved = row.insertCell();
  saved.append(note.segmentCount ? '전사 ' + note.segmentCount + '건' : '전사 없음',
    document.createElement('br'), note.hasSummary ? '요약 있음' : '요약 없음');
  return row;
}

async function loadVaultData() {
  refresh.disabled = true;
  status.textContent = '노트 불러오는 중…';
  try {
    const response = await fetch('/api/notes', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const { notes } = await response.json();
    rows.replaceChildren(...notes.map(noteRow));
    table.hidden = !notes.length;
    status.textContent = notes.length ? '노트 ' + notes.length + '개' : '표시할 Vault 노트가 없습니다.';
  } catch {
    table.hidden = true;
    status.textContent = 'Vault 데이터를 불러오지 못했습니다. 새로고침으로 다시 시도하세요.';
  } finally {
    refresh.disabled = false;
  }
}

refresh.addEventListener('click', loadVaultData);
void loadVaultData();
