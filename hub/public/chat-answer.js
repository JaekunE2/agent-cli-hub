// One read-only feed per visible conversation. Polling remains the fallback.
function chatAnswerFeed(container, host, current) {
  let ws, key, retryAt=0, retry=0, answer='', recorded='', since=0, frame=0;
  function paint() {
    if(frame) cancelAnimationFrame(frame);
    frame=0;
    const bubble=host.querySelector('.msg-live .msg-bubble');
    if (!bubble || bubble.querySelector('[data-prompt-card]')) return;
    let pre=bubble.querySelector('[data-answer-stream]');
    const show=!!answer && (!recorded || recorded!==answer.replace(/\s+/g,''));
    if (show!==!!pre) {
      const label=host.querySelector('[data-answer-wait]');
      if (label) {
        label.textContent=show?'응답 중':'응답 대기 중';
        window.hubStyleFx?.status(label.parentElement,show?'streaming':'thinking');
      }
    }
    if (!show) {
      pre?.remove();
      return;
    }
    const reveal = !pre && document.documentElement.dataset.theme==='matrix' &&
      ChatFeed.atEnd(container) && !ChatFeed.locked(host);
    if (!pre) {
      pre=document.createElement('pre');
      pre.className='chat-live-pre';
      pre.dataset.answerStream='';
      pre.setAttribute('aria-label','작성 중인 답변');
      bubble.append(pre);
    }
    const node=pre.firstChild;
    if (node?.data===answer || ChatFeed.locked(pre)) return;
    const follow=!node || ChatFeed.atEnd(pre);
    if (!node) pre.textContent=answer;
    else if (answer.startsWith(node.data)) node.appendData(answer.slice(node.length));
    else node.data=answer;
    if (follow) pre.scrollTop=pre.scrollHeight;
    if (reveal) pre.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function close() {
    if (!key && !ws && !frame && !answer) return;
    clearTimeout(retry);
    retry=0;
    const old=ws;
    ws=null;
    key=answer='';
    since=retryAt=0;
    old?.close();
    document.removeEventListener('visibilitychange',close);
    paint();
  }
  function sync(term,info,tail) {
    if (!term || document.hidden || !current()) return close();
    // A missed status read cannot invalidate an independent stream for the same terminal.
    const ok=info?.ok;
    if (!ok) {
      if (key!==term.id+'-'+term.startedAt) return close();
      info=term;
    } else if (!info.answerStream || !info.startedAt || (term.startedAt && term.startedAt!==info.startedAt)) return close();
    const next=term.id+'-'+info.startedAt;
    if (key!==next) close();
    recorded=tail?.role==='assistant'?String(tail.text).replace(/\s+/g,''):'';
    if (info.lastInputAt>since) {answer='';since=info.lastInputAt;}
    paint();
    if (ws || retry || !ok || retryAt>Date.now() || navigator.onLine===false) return;
    key=next;
    document.addEventListener('visibilitychange',close);
    connect(term.id,info.startedAt);
  }
  function connect(id,start) {
    const url=new URL('/ws/term',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    url.search=new URLSearchParams({id,start,preview:1,answer:1,delta:1});
    const socket=ws=new WebSocket(hubAuthUrl(url.href));
    socket.onclose=()=>{
      if(ws!==socket) return;
      ws=null;
      // Retry a dropped feed once, then leave recovery to normal status reads.
      const now=Date.now();
      if (navigator.onLine===false) {retryAt=0;return;}
      if (now>=retryAt && current()) {
        retry=setTimeout(()=>{
          retry=0;
          if (document.hidden || !current(id,start)) return close();
          if (navigator.onLine===false) {retryAt=0;return;}
          connect(id,start);
        },300);
      }
      retryAt=now+3000;
    };
    socket.onmessage=e=>{
      if(ws!==socket) return;
      if(!current() || !container.isConnected) return close();
      const msg=JSON.parse(e.data);
      if(msg.type!=='answer' || msg.at<since) return;
      if (typeof msg.delta==='string') {
        if (msg.offset!==answer.length || msg.at>since) return socket.close();
        answer+=msg.delta;
      } else answer=msg.text;
      if (msg.at>since) since=msg.at;
      frame ||= requestAnimationFrame(paint);
    };
  }
  return {sync,close,paint};
}

// Delivery of Esc is not confirmation that the CLI dismissed the question.
async function confirmChatSkip(key, readKey) {
  for (const delay of [120, 300, 600]) {
    await new Promise(resolve=>setTimeout(resolve, delay));
    if (await readKey() !== key) return;
  }
  throw Error('선택창이 아직 열려 있습니다. 터미널에서 건너뛰기 키를 확인하세요.');
}

function activeChatPrompt(read, lines, agent, messages, userRow) {
  const screen = read?.ok ? (read.inputLines?.length ? read.inputLines : read.lines) : lines;
  const pending = read?.ok && (read.needsInput || read.responseKind);
  const prompt = parseInteractivePrompt(screen) || (pending && agent === 'codex' ? window.HUB_GOAL_UI?.parseNonBottomPrompt?.(screen) : null);
  if (prompt?.bullet && !prompt.active && agent === 'codex' && !pending) return null;
  if (prompt?.bullet && messages?.some((m,i) => i > userRow && m.userQuestions?.some(q => prompt.question.includes(q.title)))) return null;
  return prompt;
}

// A recorded question is part of the transcript, even after later tool output.
function chatQuestionsHTML(questions, draft) {
  const hint = uiLocale().startsWith('en') ? 'Choose an option to add it to your draft.' : '선택하면 입력창에 추가됩니다.';
  return questions.map(({title, options}) => {
    const choices = options.map((label, i) => {
      const text = `<span class="chat-prompt-lbl">${esc(label)}</span>`;
      if (!draft) return `<li>${text}</li>`;
      return `<button type="button" class="chat-prompt-opt" data-question-draft><span class="chat-prompt-num">${i+1}</span>${text}</button>`;
    }).join('');
    return `<div class="chat-prompt-card" data-history-question><div class="chat-prompt-q">${esc(title)}</div>${
      !choices ? '' : draft ? `<div class="chat-prompt-opts">${choices}</div><div class="chat-prompt-foot">${hint}</div>` : `<ol>${choices}</ol>`
    }</div>`;
  }).join('');
}

window.HUB_BULLET_PROMPT = function(lines) {
  if (!Array.isArray(lines) || !lines.length) return null;
  const cleaned = lines
    .slice(-48)
    .map(l => String(l ?? '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trimEnd()
      .replace(/^\s*[│┃]/, '').replace(/[│┃]$/, '').trimEnd());
  while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
  if (cleaned.length < 3) return null;

  const tailText = cleaned.slice(-4).join('\n');
  const footerRe = /^(?:navigate[^\n]*(?:select|enter)|enter\s+(?:to\s+)?(?:confirm|select|submit)|arrow keys to select|esc\s+(?:to\s+)?(?:back|skip|cancel|deny|reject)|(?:enter|엔터)(?:키)?(?:로|를 눌러|\s*[:·])\s*(?:확인|선택)|[↑↓▲▼].*(?:이동|선택|select)|[─━═·╰╯└┘]+$)/i;
  let end = cleaned.length;
  while (end > 0) {
    const line = cleaned[end - 1].trim();
    if (line && !footerRe.test(line)) break;
    end--;
  }
  const body = cleaned.slice(0, end);
  if (body.length < 3) return null;

  const questionRe = /^\s*[?？]\s+\S/;
  let qIdx = -1;
  for (let i = body.length - 1; i >= 0; i--) {
    if (questionRe.test(body[i])) { qIdx = i; break; }
  }
  if (qIdx < 0) return null;
  // Codex keeps old questions in scrollback, followed by its answer and composer.
  if (body.slice(qIdx+1).some(line=>/^\s*(?:[›❯>▶](?!\s+[•◦○●◉])|[•◦]\s+(?:Working\s*\(|Hook failed\b)|(?:[─▸]\s*)?Worked for\b|└|■\s*Conversation interrupted|esc again\b)/i.test(line))) return null;

  const bulletRe = /^\s*(?:([›❯>▶])\s+)?([•◦○●◉])\s+(.+)$/;
  const qLines = [body[qIdx].trim()];
  const choices = [];
  for (let i = qIdx + 1; i < body.length; i++) {
    const raw = body[i];
    const m = bulletRe.exec(raw);
    if (m) {
      const label = m[3].trim();
      const selected = !!m[1] || m[2] === '●' || m[2] === '◉';
      choices.push({
        num: choices.length + 1,
        label,
        selected,
        isWriteIn: /write-in|type (?:your|something|custom)|직접\s*입력|기타\s*(?:입력)?|\bother\b/i.test(label),
      });
      continue;
    }
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (choices.length === 0) {
      if (/^[─━═·╰╯└┘]+$/.test(trimmed)) break;
      qLines.push(trimmed);
    } else if (/^\s{2,}\S/.test(raw) && !questionRe.test(raw)) {
      const prev = choices[choices.length - 1];
      prev.label = (prev.label + ' ' + trimmed).trim();
      prev.isWriteIn = /write-in|type (?:your|something|custom)|직접\s*입력|기타\s*(?:입력)?|\bother\b/i.test(prev.label);
    } else {
      return null;
    }
  }
  if (choices.length < 2) return null;

  let selectedIndex = choices.findIndex(c => c.selected);
  const active = selectedIndex >= 0 || cleaned.slice(end).some(s=>/enter|esc|select|선택|엔터|navigate/i.test(s));
  if (selectedIndex < 0) selectedIndex = 0;
  choices.forEach((c, i) => { c.num = i + 1; c.selected = i === selectedIndex; });

  const question = qLines.join('\n') || '선택이 필요합니다';
  const multi = /space\s+toggle.*enter\s+submit/i.test(tailText);
  const key = JSON.stringify([question, selectedIndex, choices.map(c => c.label), multi]);
  return { question, choices, selectedIndex, key, multi, bullet:true, active };
};

function chatToolTestStatus(rows, status) {
  for (const { m: { text } } of rows) {
    if (!/\b(?:node\s+--test|npm\s+test|pytest|cargo\s+test|go\s+test)\b/i.test(text)) continue;
    if (/\b(?:fail\s+[1-9]|[1-9]\d*\s+failing|AssertionError|exit code [1-9])\b/i.test(text)) return 'fail';
    if (/\b(?:pass|0 failed|ok)\b/i.test(text) && status !== 'fail') status = 'pass';
  }
  return status;
}

function chatToolPositions(host) {
  const positions = [];
  for (const detail of host.querySelectorAll(':scope > details.toolgrp:is([open],:focus-within)')) {
    const body = detail.lastElementChild, rows = detail._toolRows;
    const position = { key: detail.dataset.tgKey, open: detail.open };
    let i = 0, end = rows.length;
    if (detail.open) {
      const top = body.getBoundingClientRect().top;
      // Anchor inside the reading area, beyond partial rows at the upper edge.
      const target = top + body.clientHeight / 4;
      while (i + 1 < end) {
        const mid = (i + end) >>> 1;
        if (body.children[mid].getBoundingClientRect().top <= target) i = mid;
        else end = mid;
      }
      position.y = body.children[i].getBoundingClientRect().top - top;
    } else i = rows.length >> 1;
    position.gi = rows[i].gi;
    if (detail.contains(document.activeElement)) positions.unshift(position);
    else positions.push(position);
  }
  return positions;
}

function renderChatToolGroup(groups, positions, rows, branchChipsHTML) {
  // Reserve the old DOM for the fragment containing the tool being read.
  const kept = positions.find(p => p.gi >= rows[0].gi && p.gi <= rows.at(-1).gi);
  let key = kept?.key ?? String(rows[0].gi);
  while (!kept && positions.some(p => p.key === key)) key += '-start';
  const { badges = '', links = '' } = window.HUB_UX?.buildToolGroupSummaryHTML?.(rows) || {};
  const summary = `<span>도구 실행 ${rows.length}건</span>${badges}`;
  groups.set(key, { summary, rows, kept });
  return [
    `<details class="toolgrp" data-tg-key="${esc(key)}"${kept?.open ? ' open' : ''}><summary></summary><div class="toolgrp-body" tabindex="0"></div></details>`,
    links, rows.map(x => branchChipsHTML(x.gi)).join(''),
  ];
}

// Keep the disclosure, keyboard focus and inner scroll position as tools arrive.
function syncToolGroups(host, groups, terms) {
  if (!groups.size) return;
  for (const detail of host.querySelectorAll(':scope > details.toolgrp')) {
    const { summary, rows, kept } = groups.get(detail.dataset.tgKey);
    if (detail._toolSummary !== summary) {
      detail.firstElementChild.innerHTML = summary;
      detail._toolSummary = summary;
    }
    const body = detail.lastElementChild;
    const previous = detail._toolRows || [];
    let start = 0, added = 0, same = 0;
    while (previous[start]?.gi < rows[0].gi) start++;
    while (rows[added]?.gi < previous[0]?.gi) added++;
    const render = row => linkPaths(hl(row.m.text, terms));
    while (added + same < rows.length && rows[added + same].gi === previous[start + same]?.gi) {
      const row = rows[added + same];
      if (row.m.text !== previous[start + same].m.text) body.children[start + same].innerHTML = render(row);
      same++;
    }
    for (let i = 0; i < start; i++) body.firstElementChild.remove();
    while (body.childElementCount > same) body.lastElementChild.remove();
    const html = list => list.map(x => `<div>${render(x)}</div>`).join('');
    if (added) body.insertAdjacentHTML('afterbegin', html(rows.slice(0, added)));
    if (added + same < rows.length) body.insertAdjacentHTML('beforeend', html(rows.slice(added + same)));
    if (kept?.open) {
      const row = body.children[rows.findIndex(x => x.gi === kept.gi)];
      if (row) {
        const shift = row.getBoundingClientRect().top - body.getBoundingClientRect().top - kept.y;
        if (Math.abs(shift) >= .5) body.scrollTop += shift;
      }
    }
    detail._toolRows = rows;
  }
}
