'use strict';

window.startHubEvents = (handlers) => {
  if(window.QUICK_TUNNEL)return ()=>false;
  let heartbeat;
  let online = false;
  const loop = async () => {
    const controller = new AbortController();
    const resetHeartbeat = () => {
      clearTimeout(heartbeat);
      heartbeat = setTimeout(() => controller.abort(), 28000);
    };
    resetHeartbeat();
    try {
      const result = await fetch('/api/events', {
        headers: { 'x-token': TOKEN, accept: 'text/event-stream' },
        cache: 'no-store', signal: controller.signal,
      });
      if (!result.ok || !result.body || !result.headers.get('content-type')?.includes('text/event-stream')) return;
      const reader = result.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        resetHeartbeat();
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const frame = /^event: ([\w-]+)\ndata: (.+)$/m.exec(block);
          if (!frame) continue;
          if (frame[1] === 'ready') online = true;
          try { void Promise.resolve(handlers[frame[1]]?.(JSON.parse(frame[2]))).catch(() => {}); } catch {}
        }
      }
    } catch {
      // Refresh timers cover unavailable streams until the next connection.
    } finally {
      if (online) handlers.disconnected?.();
      online = false;
      clearTimeout(heartbeat);
      setTimeout(loop, 5000);
    }
  };
  void loop();
  return () => online;
};
