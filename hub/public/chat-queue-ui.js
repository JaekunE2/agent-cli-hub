'use strict';

const hasNarrowCodexSpinner = (lines) => {
  if (!Array.isArray(lines) || !lines.length) return false;
  const tail = lines.slice(-15);
  for (let i = tail.length - 1; i >= 0; i--) {
    const line = String(tail[i] ?? '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trimEnd();
    if (/^\s*(?:─+\s*Worked for\b|Worked for\b|■?\s*Conversation interrupted)/i.test(line)) return false;
    if (/^\s*[◦•]\s+Working\s*\(\d+[hms](?:\s+\d+[hms])*\s*[•·]\s*esc\b/i.test(line)) return true;
  }
  return false;
};

function supportsChatFollowup(term) {
  return term?.supportsFollowup ?? (term?.agent === 'codex' && state.features?.deliveryReceipts);
}

// Promote the original queue row once. Never resubmit the prompt on a lost acknowledgement.
async function deliverCodexFollowup(term, job, id, request = api) {
  if (!id || !job || job.mode || job.fromCard || term.agent !== 'codex' || term.supportsFollowup === false ||
      !job.sessionId || !job.startedAt || job.sessionId !== term.sessionId || job.startedAt !== term.startedAt ||
      term.projectTask || term.linkedTerm || term.directBusy || term.needsInput || term.startupBlock) return false;
  const {startedAt, sessionId} = job;
  const termId = String(term.id);
  const endpoint = '/api/term/chat-queue';
  const scope = termScopeQuery(startedAt, sessionId);
  const key = encodeURIComponent(termId);
  const confirmed = res => [res.receipt, ...(res.receipts || [])].some(r => r?.id === id && r.state === 'confirmed');
  try {
    const opts = {requireOk:true, signal:AbortSignal.timeout(4000)};
    const [queue, live] = await Promise.all([
      request(endpoint+'?term='+key+scope,opts),
      request('/api/term/read?id='+key+'&lines=30&input=1'+scope,opts)
    ]);
    if (confirmed(queue)) return true;
    const row = queue.items?.[0];
    if (!queue.live || row?.id !== id || row.state !== 'queued' || row.revision !== 1 ||
        row.startedAt !== startedAt || !row.editable || row.afterTurn || row.afterOnly || row.blockedBy ||
        row.otherSession || row.linkedTerm || row.replyId || !live.ok || live.agent !== 'codex' ||
        String(live.id) !== termId || live.startedAt !== startedAt || live.sessionId !== sessionId ||
        live.exited !== null || live.needsInput || live.startupBlock || live.hibernation || live.restoring ||
        !(live.status === 'busy' || live.turnActive ||
          (live.status === 'unknown' && hasNarrowCodexSpinner(live.lines)))) return false;
    return confirmed(await request(endpoint,{...opts,method:'POST',body:{
      termId,id,action:'send-now',revision:row.revision,expectedState:row.state,
      startedAt,expectedStartedAt:startedAt,expectedSessionId:sessionId
    }}));
  } catch { return false; }
}

const chatQueueLabels = {
  queued: '전송 대기',
  submitting: 'CLI 제출 시도',
  'not-sent': '미전송',
  uncertain: '전달 여부 확인 필요',
};

function chatDeliveryError(err) {
  if (err.delivery==='unconfirmed' && err.code!=='DELIVERY_UNKNOWN') return 'Enter를 보냈습니다. 대화에서 접수 여부를 확인하세요.';
  return err.error || err.message || '터미널 입력을 확인하지 못했습니다.';
}

// An earlier identical prompt may still be absent from the transcript when a later send fails.
function previousChatEchoes(job) {
  const hints = job.host?._liveChatHints;
  if (!hints?.length) return 0;
  const agy = state.terms.find(t => String(t.id) === job.entry.termId)?.agent === 'agy';
  const key = chatPromptKey(job.entry.text, agy);
  return hints.filter(hint => !hint.sending && !hint.confirmed && hint.termId === job.entry.termId &&
    currentChatHint(hint) && chatPromptKey(hint.text, agy) === key).length;
}

// Serialize submissions, not the agent's replies. Never borrow the current draft.
const chatOutboxes = new Map();
// Only ordinary follow-ups for an identified terminal may outlive a disconnect.
const offlineChat = (() => {
  const storageKey = 'ach-outbox-v1:' + hubRelayPrefix;
  const rows = new Map();
  const savingKey = storageKey + ':saving';
  function savedList(key) {
    try {
      const list = JSON.parse(sessionStorage.getItem(key));
      if (Array.isArray(list)) return list;
    } catch {}
    return [];
  }
  // Save only unfinished reservations on departure, never serialize the queue per keystroke.
  window.addEventListener('pagehide', event => {
    const pending = [];
    for (const jobs of chatOutboxes.values()) {
      const first=jobs.find(job=>job.durable || job.offline);
      if (first) announceQueue(first.entry.termId);
      if (event.persisted) continue;
      for (const job of jobs) {
        if (job.entry.saving && job.durable) pending.push(job.durable);
        else if (job.local) pending.push(job.offline);
      }
    }
    if (pending.length) try { sessionStorage.setItem(savingKey,JSON.stringify(pending)); } catch {}
  });
  let restored = false, restoring = false;
  // One record per submit. Keep the exact wire body for idempotent replay.
  let database;
  function store(mode, fn) {
    database ||= new Promise((resolve,reject)=>{
      const r = indexedDB.open('hub-delivery:'+hubRelayPrefix,1);
      r.onupgradeneeded = ()=>r.result.createObjectStore('pending',{keyPath:'deliveryId'});
      r.onsuccess = ()=>{
        const db=r.result;
        db.onversionchange=()=>{db.close();database=null};
        db.onclose=()=>{database=null};
        resolve(db);
      };
      r.onblocked = r.onerror = ()=>reject(new Error('대기열 저장소 오류'));
    }).catch(err=>{database=null;throw err});
    return database.then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction('pending',mode);
      const request=fn(tx.objectStore('pending'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    }));
  }
  const write=row=>store('readwrite',s=>s.put(row));
  // One transaction orders overlapping submissions across tabs. The index holds
  // only IDs for this terminal generation, account and conversation.
  const orderPrefix='lock:order:';
  const orderKey=row=>orderPrefix+JSON.stringify([row.id,row.owner]);
  const orderRange=()=>IDBKeyRange.bound(orderPrefix,orderPrefix+'\uffff');
  const orderEntry=({deliveryId,sessionId})=>({deliveryId,sessionId,...(rows.has(deliveryId) && {resume:true})});
  function valid(row) {
    return /^[a-f0-9]{32}$/.test(row?.deliveryId) && typeof row.key==='string' &&
      /^\d+$/.test(row.id) && row.startedAt && Number.isFinite(row.at) &&
      typeof row.text==='string' && row.text.trim() && !/^[\/@]/.test(row.text.trimStart()) &&
      (!row.body || row.owner);
  }
  function readEarlier(s,row,entries,items) {
    // A new terminal can accept prompts before its first transcript is bound.
    const related=item=>!item.sessionId || item.sessionId===row.sessionId;
    const ids=entries.filter(related).map(item=>item.deliveryId);
    let start=ids.length;
    while (start && !known(row.key,ids[start-1])) start--;
    for (const id of ids.slice(start)) {
      const r=s.get(id);
      r.onsuccess=()=>{
        const item=r.result;
        if (valid(item) && related(item) && item.key===row.key && orderKey(item)===orderKey(row) && item.deliveryId===id)
          items.push(item);
      };
    }
  }
  // The first offline prompt must not need a later JS callback to start its
  // write. Reserve both keys atomically, falling back if another tab got there.
  async function startOffline(row,job) {
    try {
      await store('readwrite',s=>{
        const item=orderEntry(row);
        s.add({deliveryId:orderKey(row),position:row.at,ids:[item]});
        const added=s.add({...row,position:row.at});
        queueMicrotask(()=>{try { s.transaction.commit?.(); } catch {}});
        return added;
      });
    } catch (error) {
      if (error?.name!=='ConstraintError') throw error;
      return append(row,job);
    }
  }
  function append(row,job) {
    return store('readwrite',s=>{
      const deliveryId=orderKey(row);
      const r=s.get(deliveryId);
      r.onsuccess=()=>{
        const prior=r.result?.ids || [];
        if (prior.length) {
          job.earlier=[];
          readEarlier(s,row,prior,job.earlier);
          if (row.sessionId) for (const item of prior) item.sessionId ||= row.sessionId;
        }
        row.position=Math.max(row.at,(r.result?.position || 0)+1);
        s.add(row);
        prior.push(orderEntry(row));
        s.put({deliveryId,position:row.position,ids:prior});
      };
      return r;
    });
  }
  function remove(row) {
    return store('readwrite',s=>{
      function unlink(saved) {
        if (!saved?.owner) return;
        const r=s.get(orderKey(saved));
        r.onsuccess=()=>{
          if (!r.result) return;
          const ids=r.result.ids.filter(item=>item.deliveryId!==row.deliveryId);
          if (ids.length) s.put({...r.result,ids});
          else s.delete(r.result.deliveryId);
        };
      }
      if (row.owner) unlink(row);
      else {
        const r=s.get(row.deliveryId);
        r.onsuccess=()=>unlink(r.result);
      }
      return s.delete(row.deliveryId);
    });
  }
  const owner=t=>[t.agent,t.account?.id || '',t.startedAt].join('/');
  const sameTarget=(row,t)=>t && t.exited==null && !t.restoring && String(t.id)===String(row.id) &&
    t.startedAt===row.startedAt && (!row.owner || row.owner===owner(t)) &&
    (!row.sessionId || row.sessionId===t.sessionId);
  const findTarget=row=>state.terms.find(t=>String(t.id)===String(row.id));
  const targetError=()=>Object.assign(new Error('자동 전송을 보류했습니다. 원래 세션과 메시지를 확인하세요.'),{delivery:'not-sent'});
  const identify=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)), n=>n.toString(16).padStart(8,'0')).join('');
  async function locked(row,fn) {
    if (navigator.locks) return navigator.locks.request(storageKey+row.deliveryId,fn);
    // LAN clients without Web Locks share a small, expiring claim in the same database.
    const deliveryId='lock:'+row.deliveryId, token=identify(), ttl=12000;
    const handoff=storageKey+':'+deliveryId;
    let released;
    try { released=sessionStorage.getItem(handoff); } catch {}
    async function update(action) {
      let granted=false;
      await store('readwrite',s=>{
        const r=s.get(deliveryId);
        r.onsuccess=()=>{
          const current=r.result, now=Date.now();
          const busy=current?.until>now && current.until<=now+ttl && current.token!==released;
          if (action==='claim' ? busy : current?.token!==token) return;
          if (action==='release') s.delete(deliveryId);
          else s.put({deliveryId,token,until:now+ttl});
          granted=true;
        };
        return r;
      });
      return granted;
    }
    let delay=100;
    while (!await update('claim')) {
      await new Promise(done=>setTimeout(done,delay));
      delay=Math.min(1000,delay*2);
    }
    if (released) try { sessionStorage.removeItem(handoff); } catch {}
    const timer=setInterval(()=>update('renew').catch(()=>{}),ttl/3);
    // IndexedDB writes can be cancelled on reload. Only hand off a departing document's own claim.
    const leaving=event=>{
      if (!event.persisted) try { sessionStorage.setItem(handoff,token); } catch {}
    };
    window.addEventListener('pagehide',leaving);
    try { return await fn(); }
    finally {
      window.removeEventListener('pagehide',leaving);
      clearInterval(timer);
      await update('release').catch(()=>{});
    }
  }
  // A peer can only invalidate a receipt. Check stored state before changing the queue.
  let channel;
  const notify=data=>{ try { channel?.postMessage(data); } catch {} };
  const handoffs=new Map();
  // A sibling may just have released this prompt after the user skipped a hold.
  // Give its composer first claim. A closed tab cannot stall the queue.
  function waitForComposer(id) {
    return new Promise(resolve=>{
      const finish=()=>{clearTimeout(timer);handoffs.delete(id);resolve()};
      const timer=setTimeout(finish,500);
      handoffs.set(id,finish);
    });
  }
  // Only announce a terminal number. A surviving tab reads its own matching
  // account, terminal generation and conversation in the original commit order.
  const peerQueues=new Set(), wakeKey=storageKey+':wake';
  function announceQueue(id) {
    if (channel) return notify({pending:id});
    try {
      localStorage.setItem(wakeKey,id);
      localStorage.removeItem(wakeKey);
    } catch {}
  }
  function sharePending(job) {
    if (job.shared || !disconnected()) return;
    job.shared = true;
    const row=job.durable;
    // An online submit can lose its connection after the reservation commits.
    if (row && !rows.has(row.deliveryId)) store('readwrite',s=>{
      const request=s.get(orderKey(row));
      request.onsuccess=()=>{
        const item=request.result?.ids.find(x=>x.deliveryId===row.deliveryId);
        if (item && !item.resume) {
          item.resume=true;
          s.put(request.result);
        }
      };
      return request;
    }).catch(()=>{}); // Live peers can still take over via the notification.
    announceQueue(job.entry.termId);
  }
  const targetChecks=[350,900,1800,3600];
  let targetTimer, targetAttempt=0;
  function resumePeers() {
    if (!restored || disconnected()) return;
    let waiting=false;
    for (const [key,scope] of sleeping) {
      const t=findTarget(scope);
      if (!t || t.restoring) { waiting=true; continue; }
      if (t.exited!=null || termKey(t)!==key) continue;
      const {sessions}=scope;
      const unbound=sessions.delete('');
      if (sessions.delete(t.sessionId) || unbound) peerQueues.add(String(t.id));
      if (!sessions.size) sleeping.delete(key);
      else if (!t.sessionId) waiting=true;
    }
    // A live event stream may not announce the first session binding.
    if (waiting && !targetTimer && targetAttempt<targetChecks.length) {
      targetTimer=setTimeout(()=>{
        targetTimer=null;
        if (sleeping.size && !disconnected()) void refreshOverview();
      },targetChecks[targetAttempt++]);
    } else if (!waiting && targetAttempt) {
      clearTimeout(targetTimer);
      targetTimer=null;
      targetAttempt=0;
    }
    for (const id of peerQueues) peerQueue(id,true);
  }
  function wakePeer(id) {
    if (typeof id!=='string' || !/^\d+$/.test(id)) return;
    peerQueues.add(id);
    resumePeers();
  }
  window.addEventListener('storage',event=>{
    if (event.key===wakeKey) wakePeer(event.newValue);
  });
  function peerQueue(id, takeover=false) {
    const key='term:'+id;
    const available=()=>restored && !chatSendRecovery.has(key) && !chatOutboxes.has(key);
    if (!available()) return;
    const term=findTarget({id});
    if (!takeover && (!term || term.restoring || term.exited!=null)) return;
    if (takeover) peerQueues.delete(id);
    const items=[];
    let deferred=false;
    store('readonly',s=>{
      function read(index) {
        const r=s.get(index);
        r.onsuccess=()=>{
          if (!r.result) return;
          const t=findTarget({id});
          const matches=t && !t.restoring && t.exited==null && termKey(t)===index;
          if (takeover) for (const item of r.result.ids) {
            if (matches && (!item.sessionId || item.sessionId===t.sessionId)) continue;
            remember(index,item.sessionId);
            deferred=true;
          }
          if (matches) readEarlier(s,{key,id,owner:owner(t),sessionId:t.sessionId},r.result.ids,items);
        };
        return r;
      }
      if (!takeover) return read(termKey(term));
      // A wake only names the terminal. Look up its order records even if the
      // first overview is still restoring or points at a different account.
      const prefix=orderPrefix+'['+JSON.stringify(id)+',';
      const keys=s.getAllKeys(IDBKeyRange.bound(prefix,prefix+'\uffff'));
      keys.onsuccess=()=>keys.result.forEach(read);
      return keys;
    }).then(()=>{
      if (deferred) resumePeers();
      if (!items.length) return;
      if (!sameTarget(items[0],findTarget({id}))) {
        if (takeover) {
          for (const row of items) remember(orderKey(row),row.sessionId);
          resumePeers();
        }
        return;
      }
      if (!available()) {
        if (takeover) peerQueues.add(id);
        return;
      }
      readHold(items[0]);
      if (!takeover && !items[0].hold) return;
      for (const row of items) stage(row,true);
      $('.chat-comp-host', $('#view'))?._attachPending?.(key);
      advanceChatSend(key);
    },()=>{if (takeover) peerQueues.add(id)});
  }
  function syncHeld(id) {
    if (typeof chatSendRecovery==='undefined') return;
    for (const [key,record] of chatSendRecovery) {
      if (!record.error || !record.heldId || record.sending || (id && id!==record.heldId)) continue;
      if (record.heldOwner && record.destination && !resume(record,findTarget(record.destination))) continue;
      store('readonly',s=>s.get(record.heldId)).then(saved=>{
        if (record.sending || chatSendRecovery.get(key)!==record) return;
        if (!saved) return resolveChatHold(key,record);
        readHold(saved);
        if (!saved.hold) return;
        const {error,uncertain}=saved.hold;
        if (record.error===error && record.uncertain===uncertain) return;
        Object.assign(record,{error,uncertain});
        chatSendRecovery.set(key,record);
        $('.chat-comp-host', $('#view'))?._restoreFailedSend?.(key);
        queueHubPaint();
        window.HUB_OPS?.syncInboxBadge?.();
      },()=>{}); // Keep the hold if storage is unavailable.
    }
  }
  try {
    channel=new BroadcastChannel(storageKey);
    channel.onmessage=({data})=>{
      handoffs.get(data?.deliveryId || data)?.();
      if (typeof data==='string' && /^[a-f0-9]{32}$/.test(data)) syncHeld(data);
      else if (typeof data?.held==='string' && /^\d+$/.test(data.held)) peerQueue(data.held);
      else if (data?.pending) wakePeer(data.pending);
    };
  } catch {}
  window.addEventListener('focus',()=>{
    syncHeld();
    if (!channel && state.sel?.kind==='term') peerQueue(String(state.sel.id));
  });
  // Suspended documents can miss both storage and BroadcastChannel events.
  // After the next fresh overview, check only order metadata for offline work.
  let missedWake=false;
  function recoverMissedWake() {
    missedWake=false;
    store('readonly',s=>s.getAll(orderRange())).then(orders=>{
      for (const order of orders) for (const entry of order.ids) {
        if (entry.resume && !rows.has(entry.deliveryId)) remember(order.deliveryId,entry.sessionId);
      }
      resumePeers();
    },()=>{missedWake=true});
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) return;
    missedWake=true;
    syncHeld();
  });
  window.addEventListener('pageshow',e=>{
    if (!e.persisted) return;
    missedWake=true;
    syncHeld();
    wakeVisibleView(true);
  });
  // If IndexedDB rejects a hold, share only the decision, never the prompt or error.
  const holdKey=id=>storageKey+':held:'+id;
  function readHold(row) {
    try {
      const status=localStorage.getItem(holdKey(row.deliveryId));
      if (status==='check') row.verifyOnly=true;
      if (status==='uncertain' && !row.hold?.uncertain)
        row.hold={error:'이전 전송의 접수 여부를 먼저 확인하세요.',uncertain:true};
      if (status==='failed' && !row.hold)
        row.hold={error:'자동 전송을 멈췄습니다. 메시지를 확인하고 다시 전송하세요.',uncertain:false};
    } catch {}
  }
  function clearHold(id) {
    try { localStorage.removeItem(holdKey(id)); } catch {}
  }
  async function forget(row) {
    try { await remove(row); }
    catch { toast('대기열을 정리하지 못했습니다. 다시 시도하세요.'); return false; }
    if (!row.owner || row.retry || row.hold || row.verifyOnly) clearHold(row.deliveryId);
    notify(row.deliveryId);
    return true;
  }
  // Hold a failed submission across tab closure. An explicit retry reuses the original receipt.
  async function hold(row,record,replace=false) {
    record.heldId=row.deliveryId;
    record.heldOwner=row.owner;
    record.heldSessionId=row.sessionId;
    try {
      const saved=await store('readwrite',s=>{
        const r=s.get(row.deliveryId);
        r.onsuccess=()=>{
          if(r.result && (!r.result.hold || replace))s.put({...r.result,hold:{error:String(record.error).slice(0,500),uncertain:!!record.uncertain}});
        };
        return r;
      });
      if (saved && replace) notify(row.deliveryId);
      if (saved && !saved.hold) notify({held:row.id,deliveryId:row.deliveryId});
      if (saved?.hold && !replace) {
        record.error=saved.hold.error;
        record.uncertain=!!saved.hold.uncertain;
      }
      return !!saved;
    } catch {
      try {
        localStorage.setItem(holdKey(row.deliveryId),record.uncertain?'uncertain':'failed');
        notify({held:row.id,deliveryId:row.deliveryId});
      } catch {
        record.localHold=true;
        toast('실패한 전송을 기기에 보관하지 못했습니다. 입력을 확인하세요.');
      }
      return true;
    }
  }
  function resume(record,term) {
    const row={...record.destination,deliveryId:record.heldId,owner:record.heldOwner,sessionId:record.heldSessionId,retry:true};
    return sameTarget(row,term)?row:null;
  }
  // A restored request belongs to its original scope. Changing views during
  // a handoff must not publish a permanent failure to the writer's other tabs.
  const waitForRebind=targetError();
  function requireTarget(row,fromStorage) {
    if (!matches(row)) throw fromStorage ? waitForRebind : targetError();
  }
  async function transmit(row,prepare,fromStorage=false) {
    const deliver=async()=>{
      const signal=AbortSignal.timeout(60000);
      if (fromStorage) requireTarget(row,true);
      const saved=await store('readonly',s=>s.get(row.deliveryId));
      if(!saved) return {handledElsewhere:true};
      if (fromStorage) requireTarget(saved,true);
      if (row.retry || saved.body || !writer || row.writer!==writer) readHold(saved);
      if(saved.hold && (!row.retry || (saved.hold.uncertain && !row.acceptUncertain)))
        throw Object.assign(new Error(saved.hold.error),
          {held:true,delivery:saved.hold.uncertain ? 'unconfirmed' : 'not-sent'});
      // A later "missing" response cannot undo earlier uncertainty, even after a reload.
      const onDeliveryUnknown=()=>{
        if(saved.verifyOnly)return;
        saved.verifyOnly=true;
        write(saved).catch(()=>{
          row.verifyOnly=true;
          try { localStorage.setItem(holdKey(row.deliveryId),'check'); }
          catch { toast('접수 상태를 저장하지 못했습니다. 대화 기록을 확인하세요.'); }
        });
      };
      const checkDeliveryTarget=()=>requireTarget(saved,true);
      const preparing=!saved.body;
      if(saved.body) {
        const b=saved.body;
        if(String(b.id)!==row.id || b.expectedStartedAt!==row.startedAt || b.deliveryId!==row.deliveryId ||
          b.expectedSessionId!==saved.sessionId || b.keys || b.cooperate || b.immediate || b.nativeSlash || b.text!==saved.text || !b.submit)
          throw new Error('전송 대상 또는 본문이 변경됐습니다. 확인이 필요합니다.');
        if(state.features?.deliveryLookup) {
          const receipt=await api('/api/term/delivery',{method:'POST',signal,body:b,onDeliveryUnknown,checkDeliveryTarget});
          if(receipt.ok) { await forget(row); return receipt; }
          if(receipt.code!=='DELIVERY_MISSING' || (saved.verifyOnly && !row.acceptUncertain))
            throw Object.assign(new Error('전송 결과를 확인하지 못했습니다. 중복 전송을 보류합니다.'),
              {code:'DELIVERY_UNKNOWN',delivery:'unconfirmed'});
        } else if(!row.retry || !saved.hold || saved.hold.uncertain)
          throw new Error('이전 전송의 접수 여부를 먼저 확인하세요.');
        if(row.retry && saved.hold && !saved.hold.uncertain) b.resendIfMissing=true;
      } else {
        const body=await prepare();
        saved.text=body.text;
        saved.body={...body,deliveryId:row.deliveryId,...(saved.sessionId && {expectedSessionId:saved.sessionId})};
      }
      // An interrupted retry needs a receipt lookup, not the preceding rejection.
      if(row.retry && saved.hold) {
        if(saved.hold.uncertain) saved.verifyOnly=true;
        delete saved.hold;
      }
      if(preparing || row.retry) await write(saved);
      if(row.retry) clearHold(row.deliveryId);
      requireTarget(saved,fromStorage);
      clientIncident('전송 대기',saved.id,'#'+row.deliveryId.slice(-8)+' · '+Math.max(0,Date.now()-saved.at)+' ms');
      const result=await api('/api/term/send',{method:'POST',signal,body:saved.body,onDeliveryUnknown,checkDeliveryTarget,
        deferOffline:!row.retry && state.features?.deliveryLookup});
      if(result.ok) await forget(row);
      return result;
    };
    // Publish failures before releasing the lock, or another tab can automatically retry them.
    const failed=err=>hold(row,{error:chatDeliveryError(err),
      uncertain:err.delivery!=='not-sent'},!!row.retry);
    return locked(row,async()=>{
      try {
        const result=await deliver();
        if (!result.ok && !result.handledElsewhere) await failed(result);
        return result;
      } catch (err) {
        if (err===waitForRebind && row.retry) {
          err=Object.assign(new Error('전송 결과를 확인하지 못했습니다. 중복 전송을 보류합니다.'),
            {code:'DELIVERY_UNKNOWN',delivery:'unconfirmed'});
        }
        if (err!==waitForRebind && !err.held && (row.retry || err.delivery || !disconnected())) await failed(err);
        throw err;
      }
    });
  }
  // A storage commit can finish between 'online' and receipt of the new PTY snapshot.
  let awaitingTargets = false;
  const disconnected = () => awaitingTargets || navigator.onLine === false || state.hubDown;
  const persist = () => {
    if (!rows.size) return sessionStorage.removeItem(storageKey);
    // The body lives in IndexedDB. Only legacy entries need a full copy in tab storage.
    const index = Array.from(rows.values(), row => row.owner ? { deliveryId:row.deliveryId, owner:row.owner } : row);
    sessionStorage.setItem(storageKey, JSON.stringify(index));
  };
  function known(key,id) {
    return rows.has(id) || chatSendRecovery.get(key)?.heldId===id ||
      chatOutboxes.get(key)?.some(job=>job.durable?.deliveryId===id);
  }
  function waitForEarlier(job) {
    const {key}=job.durable;
    const earlier=job.earlier.filter(item=>!known(key,item.deliveryId));
    delete job.earlier;
    if (!earlier.length) return;
    job.entry.waiting=true;
    job.ready=new Promise(resolve=>{job.release=resolve});
    for (const row of earlier) stage(row,true);
    attachChatOutbox(key,job.host);
    advanceChatSend(key);
    return job.ready;
  }
  function stage(row, peer=false, local=false) {
    rows.set(row.deliveryId,row);
    const { key, id, text } = row;
    const entry = { ...chatSendCursor(null), termId:id, text, submittedText:text,
      sending:true, waiting:true, queueLabel:disconnected()?'연결 후 자동 전송':'전송 대기' };
    const job = { host:null, entry, offline:row, peer, local, fromStorage:!!row.owner && !local };
    stageChatSend(key, job);
    if (chatSendRecovery.get(key)?.error) entry.held = true;
  }
  // Pin the destination and order synchronously. A slow commit must not lock the editor.
  let writer;
  const interruptedSave=()=>({error:'저장이 중단돼 전송을 보류했습니다. 다시 보내세요.',uncertain:false});
  function unsaved(row,record) {
    const {deliveryId,at,writer,owner,sessionId}=row;
    Object.assign(record.destination,{owner,sessionId});
    record.unsaved={deliveryId,at,writer};
    record.saveFailed=true;
    return Object.assign(new Error('기기에 저장하지 못했습니다. 탭을 닫기 전에 메시지를 복사하거나 다시 보내세요.'),{delivery:'not-sent'});
  }
  function reserve(key, term, job, offline, retry) {
    writer ||= identify();
    const row = job.durable = {key, id:String(term.id), startedAt:term.startedAt, text:job.entry.text,
      writer, deliveryId:retry?.unsaved?.deliveryId || identify(), at:Date.now(), after:job.mode==='after',
      ...(job.fromCard && {fromCard:true}), owner:owner(term), sessionId:term.sessionId||undefined};
    if (!restored && !restoring) void connected(false);
    job.entry.saving = true;
    if (offline) {
      awaitingTargets = true;
      job.entry.queueLabel = '저장 중…';
      rows.set(row.deliveryId,row);
      try { persist(); } catch {}
    }
    // Persist in submission order even if a failed write is reported late.
    // The editor stays available while the preceding reservation commits.
    const previous=retry ? null : chatOutboxes.get(key)?.at(-1);
    if (previous?.entry.saving && previous.durable) row.waitingFor=previous.durable.deliveryId;
    async function save() {
      if (row.waitingFor) {
        if (!await previous.reservation) {
          job.storageFailed=true;
          await job.ready;
          job.storageFailed=false;
        }
        delete row.waitingFor;
      }
      try {
        if (offline && !previous && !retry) await startOffline(row,job);
        else await append(row,job);
      }
      catch {
        // A transient failure must not leave a gap that a different tab can bypass.
        row.hold=interruptedSave();
        await append(row,job);
        notify({held:row.id,deliveryId:row.deliveryId});
      }
    }
    return job.reservation=save().then(() => {
      // A second tab may finish this job while it is still waiting for its turn here.
      job.entry.saving = false;
      if (offline && job.entry.waiting) {
        job.entry.queueLabel = '연결 후 자동 전송';
        paintChatPending(job.host);
      }
      // A follower can wait behind another tab's head without ever reaching defer().
      sharePending(job);
      clientIncident('기기에 저장',row.id,'#'+row.deliveryId.slice(-8));
      return true;
    }, () => {
      if (rows.delete(row.deliveryId)) try { persist(); } catch {}
      job.storageFailed = true;
      if (job.release && chatOutboxes.get(key)?.[0] === job) advanceChatSend(key);
      return false;
    });
  }
  // The dashboard can answer before it has reattached the PTY. A different
  // generation or a known different session must never inherit this message.
  async function waitForTarget(job) {
    const row=job.offline;
    const pending=t=>!t || (t.exited==null && t.startedAt===row.startedAt &&
      (t.restoring || (row.sessionId && !t.sessionId)));
    if(!pending(findTarget(row)))return;
    job.entry.queueLabel='세션 연결 확인 중…';
    paintChatPending(job.host);
    for(const delay of targetChecks){
      await new Promise(resolve=>setTimeout(resolve,delay));
      if(disconnected())throw Error('연결 대기 중');
      if(pending(findTarget(row)))await refreshOverview();
      if(disconnected())throw Error('연결 대기 중');
      if(!pending(findTarget(row)))return;
    }
  }
  async function send(job) {
    if (job.running || (disconnected() && !job.offline.hold)) return;
    const {key,id,startedAt,text,deliveryId,at,after} = job.offline;
    if (chatSendRecovery.has(key)) return;
    const entry = job.entry;
    job.running = true;
    try {
      if (job.local) {
        await append(job.offline,{});
        job.local=false;
      }
      if (job.fromStorage) requireTarget(job.offline,true);
      if(job.offline.hold)throw Object.assign(new Error(job.offline.hold.error),
        {delivery:job.offline.hold.uncertain?'unconfirmed':'not-sent'});
      if (!state.features?.deliveryReceipts || Date.now()-at>86400000)throw targetError();
      if (job.peer && !job.offline.body) {
        await waitForComposer(deliveryId);
        if (disconnected()) throw Error('연결 대기 중');
      }
      if (!job.fromStorage) await waitForTarget(job);
      const checking=(job.offline.body || job.durable) && state.features.deliveryLookup;
      if (!checking || job.fromStorage) requireTarget(job.offline,job.fromStorage);
      Object.assign(entry,chatSendCursor(job.host),{held:false,waiting:false,queueLabel:checking?'접수 확인 중…':'전송 중…'});
      paintChatPending(job.host);
      const body={id,text,deliveryId,expectedStartedAt:startedAt,submit:true,queueIfBusy:true,waitForReady:true,
        ...(after && {afterTurn:true})};
      const result = await transmit(job.offline,()=>{
        // We acquired an unprepared request. Take over this writer's remaining
        // batch without another grace period, still locking every receipt.
        if (job.peer && job.offline.writer) {
          for (const next of chatOutboxes.get(key) || [])
            if (next.offline?.writer===job.offline.writer) next.peer=false;
        }
        return body;
      },job.fromStorage);
      if (result.handledElsewhere) removePendingChatMessage(job.host,entry);
      else {
        if (!result.ok) throw Object.assign(new Error(result.error || '터미널 입력을 확인하지 못했습니다.'),{delivery:result.delivery});
        Object.assign(entry,{sending:false,deliveredAt:result.queueId ? null : Date.now(),queueLabel:'',queueId:result.queueId,promptDigest:result.promptDigest,until:Date.now()+30000});
        paintChatPending(job.host);
      }
      job.host?._triggerPoll?.();
    } catch (err) {
      if (err===waitForRebind) {
        removePendingChatMessage(job.host,entry);
        remember(orderKey(job.offline),job.offline.sessionId);
      } else if (entry.confirmed && err.delivery !== 'not-sent' && !err.held) {
        await offlineChat.forget(job.offline);
      } else if (disconnected() && err.delivery===undefined) {
        job.running=false;
        entry.waiting=true;
        entry.queueLabel='연결 후 자동 전송';
        paintChatPending(job.host);
        return;
      } else {
        removePendingChatMessage(job.host,entry);
        const record = { ...entry, confirmed:false, sending:false, typed:text, attachments:[], destination:{id,startedAt,sessionId:job.offline.sessionId},
          ...(job.offline.fromCard && {fromCard:true,areaReview:true}),
          error:err.message, uncertain:err.delivery!=='not-sent', deliveryMode:after?'after':undefined };
        if (record.uncertain) record.priorEchoes = previousChatEchoes(job);
        if (job.local) {
          record.error=unsaved(job.offline,record).message;
          record.uncertain=false;
        }
        if (job.local || await hold(job.offline,record)) {
          chatSendRecovery.set(key,record);
          $('.chat-comp-host', $('#view'))?._restoreFailedSend?.(key,record);
          queueHubPaint();
          toast(record.error);
        }
      }
    }
    rows.delete(deliveryId);
    try { persist(); } catch { toast('대기열을 저장할 수 없습니다.'); }
    advanceChatSend(key,job);
  }
  // A new tab shares IndexedDB, not the other tab's account or conversation.
  // Keep only scope metadata until an overview binds that exact destination.
  const sleeping=new Map();
  const termKey=t=>orderKey({id:String(t.id),owner:owner(t)});
  function remember(key,sid) {
    if (!sleeping.has(key)) {
      let id;
      try { [id]=JSON.parse(key.slice(orderPrefix.length)); } catch { return; }
      if (!/^\d+$/.test(id)) return;
      sleeping.set(key,{id,sessions:new Set()});
    }
    sleeping.get(key).sessions.add(sid || '');
  }
  async function loadPending() {
    const pending=[];
    const stored=await store('readonly',s=>{
      const ids=s.getAllKeys(IDBKeyRange.bound('0','g',false,true));
      const orders=s.getAll(orderRange());
      orders.onsuccess=()=>{
        if (!ids.result.length) return;
        // Older clients stored individual messages without an order record.
        const wanted=new Set(ids.result);
        const targets=new Map();
        for (const t of state.terms) if (!t.restoring && t.exited==null) targets.set(termKey(t),t);
        for (const {deliveryId:key,ids:entries} of orders.result) {
          const t=targets.get(key);
          for (const entry of entries) {
            if (t && (!entry.sessionId || t.sessionId===entry.sessionId)) continue;
            if (wanted.delete(entry.deliveryId)) remember(key,entry.sessionId);
          }
        }
        for (const id of wanted) {
          const r=s.get(id);
          r.onsuccess=()=>{if (r.result) pending.push(r.result)};
        }
      };
      return ids;
    });
    return {pending,stored:new Set(stored)};
  }
  async function restoreFailedHeads(pending,stored) {
    for (const [key,record] of chatSendRecovery) {
      if (!record.saveFailed || !record.unsaved || record.sending) continue;
      const row={...record.destination,...record.unsaved,key,text:record.text,
        ...(record.fromCard && {fromCard:true}), after:record.deliveryMode==='after',hold:interruptedSave()};
      if (!valid(row) || !row.owner) continue;
      if (!stored.has(row.deliveryId)) {
        try { await append(row,{}); }
        catch { continue; } // The tab still owns this failed draft and its followers.
        pending.push(row);
      }
      delete record.saveFailed;
      delete record.unsaved;
      record.error=row.hold.error;
      record.heldId=row.deliveryId;
      record.heldOwner=row.owner;
      record.heldSessionId=row.sessionId;
      chatSendRecovery.set(key,record);
      $('.chat-comp-host', $('#view'))?._restoreFailedSend?.(key);
    }
  }
  async function connected(freshOverview = true) {
    if (freshOverview && navigator.onLine !== false) awaitingTargets = false;
    if (restoring) return;
    if (!restored) {
      restoring=true;
      try {
        const prior = savedList(storageKey);
        const interrupted = savedList(savingKey);
        const {pending,stored} = await loadPending().catch(error => {
          if (error && error.name !== 'AbortError') throw error;
          return loadPending();
        });
        await restoreFailedHeads(pending,stored);
        // A tab can reload before IndexedDB commits. A committed row always wins.
        const local=new Set();
        for (const row of interrupted) {
          if (!valid(row) || !row.owner || row.body || stored.has(row.deliveryId) || pending.some(item=>item.deliveryId===row.deliveryId)) continue;
          // A follower waiting on a known reservation never started its own write.
          const failed=chatSendRecovery.get(row.key)?.unsaved;
          const waiting=row.waitingFor && (failed?.deliveryId===row.waitingFor || pending.some(item=>
            item.deliveryId===row.waitingFor && item.key===row.key && item.owner===row.owner && item.writer===row.writer));
          if (!waiting) row.hold={error:'저장 중 화면이 닫혔습니다. 대화 기록을 확인하세요.',uncertain:true};
          if (failed || local.has(row.waitingFor)) local.add(row.deliveryId);
          else try { await append(row,{}); } catch { local.add(row.deliveryId); }
          pending.push(row);
        }
        syncHeld();
        if (prior.length && prior.every(x=>x?.owner)) sessionStorage.removeItem(storageKey);
        for(const legacy of prior) if (!legacy.owner) pending.push(legacy);
        for (const row of pending.sort((a,b)=>(a.position || a.at)-(b.position || b.at))) {
          if (!valid(row) || rows.has(row.deliveryId)) continue;
          // The overview may have changed while the transaction was settling.
          if (row.owner && !local.has(row.deliveryId) && !sameTarget(row,findTarget(row))) {
            remember(orderKey(row),row.sessionId);
            continue;
          }
          readHold(row);
          const held=chatSendRecovery.get(row.key);
          if(held?.heldId===row.deliveryId) {
            if (row.hold || held.localHold || !row.body || held.sending) continue;
            resolveChatHold(row.key,held);
          }
          if (!row.owner) { delete row.body; await write(row); }
          if (chatOutboxes.get(row.key)?.some(job=>job.durable?.deliveryId===row.deliveryId)) continue;
          stage(row,false,local.has(row.deliveryId));
        }
        if (interrupted.length) sessionStorage.removeItem(savingKey);
        restored=true;
      } catch { toast('대기열을 불러올 수 없습니다.'); }
      finally {
        restoring=false;
        const host=typeof document!=='undefined' && document.querySelector('.chat-comp-host');
        for (const [key, jobs] of chatOutboxes) {
          if (jobs[0]?.offline) host?._attachPending?.(key);
          else if (jobs[0]?.release) advanceChatSend(key);
        }
      }
    }
    if (restored && freshOverview && missedWake && !document.hidden && !disconnected()) recoverMissedWake();
    resumePeers();
    if (restored && rows.size) for (const [job] of chatOutboxes.values()) if (job?.offline) void send(job);
  }
  function defer(job, fresh = false) {
    const row=job.durable;
    job.offline=row;
    sharePending(job);
    if (fresh) job.durable = null;
    else job.fromStorage = true;
    rows.set(row.deliveryId,row);
    Object.assign(job.entry,{sending:true,waiting:true,queueLabel:fresh?'연결 후 자동 전송':'재연결 후 접수 확인'});
    const hints=job.host?._liveChatHints;
    if(hints && !hints.includes(job.entry)) hints.unshift(job.entry);
    paintChatPending(job.host);
  }
  window.addEventListener('online',()=>{
    if (rows.size || peerQueues.size || sleeping.size) awaitingTargets = true;
    if (awaitingTargets || state.hubDown || !state.chatEventsOnline?.()) void refreshOverview();
  });
  window.addEventListener('offline',()=>document.querySelector('.chat-scroll')?._triggerPoll?.(performance.now()));
  const matches=row=>sameTarget(row,findTarget(row));
  return {connected,send,resumePeers,disconnected,reserve,unsaved,waitForEarlier,transmit,defer,hold,resume,matches,waitForRebind,
    waitsForRestore: job => restoring || (!restored && (job.offline || (job.durable && !job.storageFailed))),
    forget:row=>locked(row,()=>forget(row)).catch(()=>{toast('기기의 전송 기록을 확인하지 못했습니다.');return false;})};
})();
function resolveChatHold(key, record, clearDraft = true) {
  if (!record || record.sending || chatSendRecovery.get(key) !== record) return;
  chatSendRecovery.delete(key);
  $('.chat-comp-host', $('#view'))?._clearFailedSend?.(key, record, clearDraft);
  advanceChatSend(key);
  renderSide();
  window.HUB_OPS?.syncInboxBadge?.();
}
function stageChatSend(key, job, retry) {
  const dest=job.offline || job.durable || job;
  if(dest.startedAt)job.entry.deliveryTarget={
    id:job.entry.termId,startedAt:dest.startedAt,sessionId:dest.sessionId,owner:dest.owner
  };
  const list = chatOutboxes.get(key) || [];
  chatOutboxes.set(key, list);
  // While loading the saved queue, new submits stay editable and wait behind older rows.
  const before = job.offline ? list.findIndex(item => item.release) : -1;
  if (retry) list.unshift(job);
  else if (before >= 0) list.splice(before, 0, job);
  else list.push(job);
  if (!job.offline && (list[0] !== job || (!retry && offlineChat.waitsForRestore(job)))) {
    job.entry.waiting = true;
    job.ready = new Promise(resolve => { job.release = resolve; });
  }
  if (job.host) {
    const hints = job.host._liveChatHints ||= [];
    const firstWaiting = retry ? hints.findIndex(item => item.waiting) : -1;
    if (firstWaiting >= 0) hints.splice(firstWaiting, 0, job.entry);
    else hints.push(job.entry);
    paintChatPending(job.host);
  }
}
function advanceChatSend(key, done) {
  const list = chatOutboxes.get(key);
  if (done && list?.[0] === done) list.shift();
  if (!list?.length) {
    chatOutboxes.delete(key);
    return offlineChat.resumePeers();
  }
  if (offlineChat.waitsForRestore(list[0])) return;
  if (chatSendRecovery.has(key)) {
    list[0].entry.held = true;
    paintChatPending(list[0].host);
    return;
  }
  const next = list[0];
  if (next.offline) return void offlineChat.send(next);
  if (next.release) {
    next.entry.waiting = next.entry.held = false;
    paintChatPending(next.host);
    next.release();
    delete next.release;
  }
}
function attachChatOutbox(key, host) {
  if (!host) return;
  const jobs = chatOutboxes.get(key);
  if (!jobs?.length) return;
  const queued = new Set(jobs.map(job => job.entry));
  const hints = (host._liveChatHints || []).filter(hint => !queued.has(hint));
  const first = jobs[0];
  // Keep accepted prompts ahead of later sends until their transcript rows arrive.
  if (first.host && first.host !== host) {
    for (const hint of first.host._liveChatHints || []) {
      if (!hint.sending && !hint.confirmed && hint.deliveryTarget && hint.termId === first.entry.termId &&
          currentChatHint(hint) && !hints.includes(hint)) hints.push(hint);
    }
  }
  for (const job of jobs) {
    job.host = host;
    if (!job.entry.confirmed) hints.push(job.entry);
  }
  host._liveChatHints = hints;
  paintChatPending(host);
}

let chatQueuePanelId = 0;
function queuedReviewLabel(item) {
  const name = {auto:'자동',parallel:'병렬 2명',agy:'AGY',claude:'Claude',codex:'Codex'}[item.cooperate];
  return name ? ' · ' + name + ' 검토' : '';
}
function mountChatQueue(root, chatHost) {
  const endpoint = '/api/term/chat-queue';
  const id = `chat-queue-${++chatQueuePanelId}`;
  root.innerHTML = `<section id="${id}" class="chat-queue-panel" aria-label="메시지 전송 대기열" hidden>
    <p class="ums" role="status" data-queue-note></p><ol class="chat-queue-list"></ol>
  </section><button type="button" class="ghost btn-sm" data-chat-queue aria-controls="${id}" aria-expanded="false">${ICO.clock}<span></span>${ICO.chevDown || ''}</button>`;
  const toggle = $('[data-chat-queue]', root);
  const toggleLabel = $('span:not(.ico)', toggle);
  const panel = $('.chat-queue-panel', root);
  const note = $('[data-queue-note]', root);
  const list = $('.chat-queue-list', root);
  let refreshPending = false, binding = 0;
  let termId, startedAt, sessionId, summary, rendered, lastRead = 0, revision = 0, reading = false, changing = false;

  function label(count) {
    const text = count ? `전송 대기 · ${count}` : '전송 대기';
    if (toggleLabel.textContent !== text) toggleLabel.textContent = text;
    if (!count) {
      if (root.contains(document.activeElement)) $('[data-chat-prompt]', root.parentElement)?.focus({ preventScroll: true });
      if (!panel.hidden) expand(false);
    }
    if (root.hidden !== !count) root.hidden = !count;
  }

  let snapshot=[], unopened;
  function render({ items, live }) {
    label(items.length);
    if (list.hasAttribute('inert')) list.removeAttribute('inert');
    // A closed queue only needs its count and the pending labels in chat.
    unopened = panel.hidden && items.length ? { items, live } : null;
    if (unopened) return;
    const paused = ['not-sent', 'uncertain'].includes(items[0]?.state);
    const message = paused && items.length > 1 ? '첫 메시지를 처리하면 다음 메시지가 이어서 전송됩니다.' : '';
    if (note.textContent !== message) note.textContent = message;
    if (note.hidden !== !message) note.hidden = !message;
    const rows = items.map((item, index) => {
      const blocked = ['not-sent', 'uncertain'].includes(item.state);
      const sendNow = !item.linkedTerm && !item.otherSession && live && !item.afterOnly && ['queued', 'not-sent'].includes(item.state);
      const move=(by,key,label)=>item.editable && items[index+by]?.editable
        ? '<button type="button" class="ghost btn-sm" data-queue-action="'+key+'">'+label+'</button>' : '';
      const time = item.at ? new Date(item.at).toLocaleTimeString() : '';
      return `<li data-queue-id="${esc(item.id)}" data-state="${esc(item.state)}">
        <div class="chat-queue-row">
          <span class="ums">${esc(item.afterTurn && item.state==='queued' ? '작업 완료 후 실행' : chatQueueLabels[item.state] || item.state)}${esc(queuedReviewLabel(item))}${time ? ` · ${esc(time)}` : ''}</span>
          ${item.state !== 'submitting' ? '<button type="button" class="ghost btn-sm" data-queue-action="skip">제거</button>' : ''}
        </div>
        <div class="chat-queue-text">${item.otherSession ? '다른 대화의 메시지입니다. 원래 대화에서 확인하세요.' : esc(item.text)}</div>
        ${item.linkedTerm ? '<button type="button" class="btn-sm" data-queue-action="send-linked">실행 창으로 보내기 · t:'+esc(String(item.linkedTerm.id))+'</button>' : ''}
        ${item.blockedBy ? `<p class="ums">${esc(item.blockedBy)}</p>` : ''}
        ${item.editable ? `<div class="chat-queue-actions"><button type="button" class="ghost btn-sm" data-queue-action="edit">수정</button>
          ${move(-1,'up','위로')}${move(1,'down','아래로')}</div>` : ''}
        ${item.error ? `<p class="ums">${esc(item.error)}</p>` : ''}
        ${sendNow || (blocked && !item.otherSession) ? `<div class="chat-queue-actions">
          ${live && /CLI 입력창/.test(item.error || '') ? '<button type="button" class="btn-sm" data-queue-action="inspect">터미널 확인</button>' : ''}
          ${sendNow ? '<button type="button" class="btn-sm" data-queue-action="send-now">즉시 보내기</button>' : ''}
          ${live && (item.state === 'uncertain'||item.afterOnly && item.state==='not-sent') ? '<button type="button" class="btn-sm" data-queue-action="retry">다시 전송</button>' : ''}
          ${index === 0 && item.canRecover ? '<button type="button" class="btn-sm primary" data-queue-action="recover">새 세션에서 이어서 전송</button>' : ''}
          ${item.state === 'uncertain' ? '<button type="button" class="btn-sm" data-queue-action="confirm">받은 것으로 표시</button>' : ''}
          ${item.canAcknowledge ? '<button type="button" class="btn-sm" data-queue-action="confirm">이미 처리함</button>' : ''}
        </div>` : ''}
      </li>`;
    });
    const html = rows.join('');
    // Never apply actions for new text to a selected row that still shows old text.
    const request=revision;
    if (html !== rendered && ChatFeed.defer(list, () => {
      if (root.isConnected && request===revision) render({items,live});
    })) {
      snapshot=[];
      return;
    }
    snapshot=items;
    if (html === rendered) return;
    const focused = list.contains(document.activeElement) && document.activeElement;
    const rowId = focused && focused.closest('[data-queue-id]')?.dataset.queueId;
    const scroll = panel.scrollTop;
    ChatFeed.patch(list, rows);
    rendered = html;
    panel.scrollTop = scroll;
    if (focused) {
      const next = [...list.children].find(row => row.dataset.queueId === rowId)?.querySelector(`[data-queue-action="${focused.dataset.queueAction}"]`);
      (next || toggle).focus({ preventScroll: true });
    }
  }

  async function load(action, row, edit) {
    if (!termId || changing || (!action && reading)) return;
    const request = ++revision;
    let verifyEdit = false;
    const currentTerm = termId;
    const queued = chatHost?._liveChatHints?.filter(item => item.queueId && item.termId === termId) || [];
    const current = () => root.isConnected && request === revision && currentTerm === termId;
    reading = true;
    changing = Boolean(action);
    lastRead = Date.now();
    if (action) list.setAttribute('aria-busy', 'true');
    try {
      const signal=AbortSignal.timeout(action && action !== 'edit' ? 60000 : window.HUB_RELAY ? 16000 : 10000);
      const response = action
        ? await api(endpoint, { requireOk: true, signal, method: 'POST', body: { termId, id: row.dataset.queueId, expectedState: row.dataset.state, action, expectedStartedAt:startedAt, expectedSessionId:sessionId || undefined, ...edit } })
        : await api(`${endpoint}?term=${encodeURIComponent(termId)}`+termScopeQuery(startedAt,sessionId), { requireOk: true, signal });
      if (current() && (action || !refreshPending)) {
        let changed = false, delivered = false;
        const removed = new Set();
        for (const hint of queued) {
          const item = response.items.find(x => x.id === hint.queueId);
          if (item?.otherSession) { removed.add(hint); continue; }
          if (item) {
            if (item.editable && hint.submittedText!==item.text) {
              hint.text=hint.submittedText=item.text;
              changed=true;
            }
            const status = item.state==='queued' ? item.blockedBy || (item.afterTurn ? '작업 완료 후 실행' : '허브 접수 · CLI 전달 대기') : chatQueueLabels[item.state];
            const next = status + queuedReviewLabel(item);
            if (hint.queueLabel !== next) { hint.queueLabel = next; changed = true; }
          } else if ((response.receipts || []).some(r=>r.id===hint.queueId && r.state==='confirmed')
              || (response.receipt?.id === hint.queueId && response.receipt.state === 'confirmed')) {
            const note = (response.receipts || []).find(r=>r.id===hint.queueId)?.coopNote;
            if (note) toast(note,5000);
            delivered = true;
            hint.deliveredAt = Date.now();
            delete hint.queueId;
            delete hint.queueLabel;
            hint.until = Date.now() + 30000;
          } else {
            removed.add(hint);
          }
        }
        if (removed.size) chatHost._liveChatHints = chatHost._liveChatHints.filter(hint => !removed.has(hint));
        // Status and text edits are local. Only delivery or removal needs a fresh transcript.
        if (changed || delivered || removed.size) paintChatPending(chatHost);
        if (delivered || removed.size) chatHost._triggerPoll?.();
        render(response);
        const term = state.terms.find(t=>String(t.id)===currentTerm && t.startedAt===startedAt);
        if (action && term?.queuedChatId===row.dataset.queueId && term.queuedChatState===row.dataset.state &&
            (!sessionId || !term.sessionId || term.sessionId===sessionId)) {
          term.queuedChatId=response.items[0]?.id;
          term.queuedChatState=response.items[0]?.state || '';
          term.queuedChatCount=response.items.length;
          renderSide(false);
        }
        if (action && !panel.hidden) window.hubStyleFx?.reveal?.(list,'[data-queue-id]');
      }
      if (action) {
        void refreshOverview();
        if(action==='send-linked' && response.receipt?.id===row.dataset.queueId &&
           response.receipt.state==='confirmed')toast('실행 터미널에 전달했습니다.');
        if (action === 'edit') return true;
        if (response.recoveredTerm && current()) {
          openResumedTerm(response.recoveredTerm, { kind: 'codex' }, 'chat');
          toast('남아 있는 대화 이력과 메시지를 새 Codex 세션에 전달했습니다.');
        }
      }
    } catch (error) {
      if (current() && (action || !refreshPending)) {
        if (error.code==='SESSION_CHANGED' || error.code==='TERMINAL_CHANGED') {
          unopened = null;
          snapshot = [];
          list.innerHTML = rendered = '';
        }
        const unknown=!error.status || error.status>=500 || error.status===408;
        note.hidden = false;
        if (!action || unknown) {
          // Disable stale actions. A lost POST response only warrants a read.
          snapshot=[];
          unopened=null;
          list.setAttribute('inert','');
          if (action) {
            refreshPending=true;
            note.textContent='전송 상태 확인 중…';
          } else {
            note.textContent=unknown ? '대기열을 불러올 수 없습니다.' : error.message;
            const retry=document.createElement('button');
            retry.type='button';
            retry.className='ghost btn-sm';
            retry.textContent='다시 불러오기';
            retry.onclick=()=>{if (!reading) {note.textContent='전송 상태 확인 중…';void load();}};
            note.append(retry);
          }
        } else note.textContent = error.message;
        if (action === 'edit') {
          verifyEdit = unknown || error.status === 409 || error.status === 404;
          refreshPending ||= verifyEdit;
          return unknown ? null : error;
        }
      }
    } finally {
      if (request === revision) {
        reading = changing = false;
        if (list.hasAttribute('aria-busy')) list.removeAttribute('aria-busy');
        if (refreshPending && root.isConnected) {
          refreshPending = false;
          if (verifyEdit) await load();
          else void load();
        }
      }
    }
  }

  async function editPending(target) {
    const opened = binding;
    const bound = () => root.isConnected && opened === binding;
    const find = () => bound() && snapshot.find(item => item.id === target.id);
    const findRow = () => [...list.children].find(el => el.dataset.queueId === target.id);
    const unchanged = item => item?.editable && !item.otherSession && item.state === target.state &&
      item.startedAt === target.startedAt && item.revision === target.revision && item.text === target.text;
    const conflict = item => ({
      error: item?.editable && !item.otherSession ? '대기 메시지가 변경되어 덮어쓰지 않았습니다.' : '이 대기 메시지는 더 이상 수정할 수 없습니다.',
      copyOnly: true
    });
    await promptHubInput({
      title:'대기 메시지 수정', label:'이미 전송이 시작되면 변경되지 않습니다.',
      value:target.text, multiline:true, action:'저장',
      async onSave(text) {
        if (!text) return {error:'메시지를 입력하세요.'};
        if (text === target.text) return;
        if (!bound()) return conflict();
        if (list.hasAttribute('inert') && !reading) await load();
        if (bound() && (changing || list.hasAttribute('inert'))) return {error:'대기열을 불러올 수 없습니다.'};
        // Status updates may replace or move the row while its editor is open.
        const item = find();
        if (item && !item.otherSession && item.text === text) return;
        const row = findRow();
        if (!unchanged(item) || row?.dataset.state !== target.state || panel.hidden) return conflict(item);
        const result = await load('edit', row, {revision:target.revision, startedAt:target.startedAt, text});
        if (result === true) return;
        if (!bound() || result?.status === 404 || result?.code === 'SESSION_CHANGED' || result?.code === 'TERMINAL_CHANGED') return conflict();
        if (list.hasAttribute('inert')) return {error:'저장 여부를 확인할 수 없습니다. 다시 저장하면 먼저 대기열을 확인합니다.'};
        const latest = find();
        if (latest && !latest.otherSession && latest.text === text) return;
        if (!unchanged(latest)) return conflict(latest);
        return {error:result?.message || '저장하지 못했습니다.'};
      }
    });
    if (bound() && !root.hidden && document.activeElement === document.body) {
      const button = !panel.hidden && !list.inert && findRow()?.querySelector('[data-queue-action=edit]');
      (button || toggle).focus({preventScroll:true});
    }
  }

  function expand(open) {
    if (panel.hidden === open) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    }
    if (open) {
      if (root.hidden) root.hidden = false;
      if (unopened) render(unopened);
      if (!list.childElementCount) {
        note.hidden = false;
        note.textContent = '전송 상태 확인 중…';
      }
      void load();
    }
  }
  toggle.onclick = () => expand(panel.hidden);
  list.onclick = async event => {
    const button = event.target.closest('[data-queue-action]');
    if (!button || changing) return;
    const row = button.closest('[data-queue-id]');
    const action = button.dataset.queueAction;
    const index=snapshot.findIndex(item=>item.id===row.dataset.queueId);
    const target=snapshot[index];
    if(!target || target.state!==row.dataset.state) return toast('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
    const edit={revision:target.revision,startedAt:target.startedAt};
    if(action==='send-linked'){
      const peer=target.linkedTerm;
      if(!peer || !await confirmHubMessage('같은 대화의 실행 터미널에서 이 메시지를 보낼까요? t:'+peer.id))return;
      edit.linkedTerm=peer;
    }
    if (action === 'edit') return editPending(target);
    if(action==='up'||action==='down'){
      const neighbor=snapshot[index+(action==='up'?-1:1)];
      if(!neighbor?.editable)return;
      edit.adjacent=neighbor.id;
      edit.neighborRevision=neighbor.revision;
    }
    if (action === 'inspect') return select({ kind: 'term', id: String(termId) }, IS_MOBILE ? 'screen' : 'split');
    if (action === 'retry' && row.dataset.state === 'uncertain'
      && !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
    if (action === 'confirm' && target.canAcknowledge && !await confirmHubMessage(
      '이 메시지는 다시 보내지 않고 대기열과 알림에서 제외합니다.' +
      (index === 0 && snapshot.length > 1 ? ' 다음 메시지가 이어서 전송됩니다.' : '') + ' 처리할까요?')) return;
    if (action === 'skip') {
      const prompt = target.otherSession ? '다른 대화의 메시지를 이 터미널의 대기열에서 제외할까요?'
        : row === list.firstElementChild && list.children.length > 1
        ? '이 메시지를 대기열에서 제외하고 다음 메시지로 진행할까요?'
        : '이 메시지를 대기열에서 제외할까요?';
      if (!await confirmHubMessage(prompt)) return;
    }
    const visible=snapshot[index];
    if (!changing && root.isConnected && list.contains(row) && visible?.id===target.id &&
        visible.revision===target.revision && visible.state===target.state) void load(action,row,edit);
    else toast('대기 메시지 상태가 변경됐습니다. 다시 확인하세요.');
  };
  root.openQueue = () => { expand(true); toggle.focus({ preventScroll: true }); };
  return (term,historySid) => {
    const bound = term?.sessionId || (term && historySid) || undefined;
    if (String(term?.id || '') !== termId || term?.startedAt !== startedAt || bound !== sessionId) {
      startedAt = term?.startedAt;
      sessionId = bound;
      termId = root.dataset.queueTerm = String(term?.id || '');
      ++revision;
      ++binding;
      refreshPending = reading = changing = false;
      list.removeAttribute('aria-busy');
      unopened = null;
      snapshot = [];
      list.innerHTML = rendered = '';
      note.textContent = '';
      list.removeAttribute('inert');
      expand(false);
      summary = '';
    }
    const state = term?.queuedChatState;
    const count = term?.queuedChatCount || 0;
    const next = `${state}:${count}`;
    if (summary !== next) {
      summary = next;
      if (reading) refreshPending = true;
      label(count);
      lastRead = 0;
    }
    if ((!panel.hidden || chatHost?._liveChatHints?.some(item => item.queueId)) && Date.now() - lastRead >= (typeof hubReadPace==='undefined'?2500:hubReadPace.delay(2500))) void load();
  };
}

async function openChatQueue(termId) {
  const find = () => [...document.querySelectorAll('[data-chat-queue-host]')]
    .find(root => root.dataset.queueTerm === String(termId) && root.getClientRects().length);
  if (!find()) await select({ kind: 'term', id: termId }, 'chat', true);
  find()?.openQueue();
}
