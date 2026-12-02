'use strict';

// Assistant Core (Phase A & B):
// - Personalized memory (preferences, tone, rules; blocks secrets/tokens)
// - Keyless weather via Open-Meteo
// - Morning / on-demand briefing combining weather, calendar/todo, Gmail, Naver Mail
// - Built-in document creation (.md, .html, .csv)

const fs = require('node:fs');
const path = require('node:path');

const SECRET_RE = /(?:sk-[a-zA-Z0-9_-]{12,}|ghp_[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b)/i;

const WMO_KO = {
  0: '맑음',
  1: '대체로 맑음',
  2: '구름 조금',
  3: '흐림',
  45: '안개',
  48: '짙은 안개',
  51: '약한 이슬비',
  53: '이슬비',
  55: '강한 이슬비',
  61: '약한 비',
  63: '비',
  65: '강한 비',
  71: '약한 눈',
  73: '눈',
  75: '강한 눈',
  80: '소나기',
  81: '강한 소나기',
  95: '뇌우',
};

function todayIsoLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createAssistantCore({ baseDir }) {
  const DATA = path.join(baseDir, 'data');
  const MEM_FILE = path.join(DATA, 'assistant-memory.json');
  const DOC_DIR = path.join(baseDir, 'uploads', 'assistant-docs');

  const defaultMemory = () => ({
    profile: {
      name: '',
      tone: '간결하고 실무적인 한국어',
      city: '서울',
      lat: 37.5665,
      lon: 126.9780,
    },
    rules: [
      '외부 발송·결제·삭제 작업 전에는 반드시 사용자 승인을 받는다.',
      '비밀번호·토큰·카드번호는 대화/메모리에 저장하지 않는다.',
    ],
    notes: [],
    enabledSkills: [],
    enabledMcps: [],
    updatedAt: null,
  });

  function readMemory() {
    try {
      const raw = JSON.parse(fs.readFileSync(MEM_FILE, 'utf8'));
      const def = defaultMemory();
      return {
        profile: { ...def.profile, ...(raw?.profile || {}) },
        rules: Array.isArray(raw?.rules) ? raw.rules.map(String).filter(Boolean).slice(0, 30) : def.rules,
        notes: Array.isArray(raw?.notes) ? raw.notes.map(String).filter(Boolean).slice(0, 50) : [],
        enabledSkills: Array.isArray(raw?.enabledSkills) ? raw.enabledSkills.map(String).filter(Boolean).slice(0, 50) : [],
        enabledMcps: Array.isArray(raw?.enabledMcps) ? raw.enabledMcps.map(String).filter(Boolean).slice(0, 30) : [],
        updatedAt: raw?.updatedAt || null,
      };
    } catch {
      return defaultMemory();
    }
  }

  function assertNoSecret(text) {
    if (SECRET_RE.test(String(text || ''))) {
      throw new Error('비밀번호·API 키·카드번호 등 민감정보는 비서 메모리에 저장할 수 없습니다.');
    }
  }

  function saveMemory(input = {}) {
    const cur = readMemory();
    const nextProfile = { ...cur.profile, ...(input.profile && typeof input.profile === 'object' ? input.profile : {}) };
    nextProfile.name = String(nextProfile.name || '').slice(0, 60);
    nextProfile.tone = String(nextProfile.tone || '').slice(0, 120);
    nextProfile.city = String(nextProfile.city || '서울').slice(0, 60);
    nextProfile.lat = Number.isFinite(Number(nextProfile.lat)) ? Number(nextProfile.lat) : 37.5665;
    nextProfile.lon = Number.isFinite(Number(nextProfile.lon)) ? Number(nextProfile.lon) : 126.9780;

    const rules = Array.isArray(input.rules)
      ? input.rules.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30)
      : cur.rules;
    const notes = Array.isArray(input.notes)
      ? input.notes.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 50)
      : cur.notes;
    const enabledSkills = Array.isArray(input.enabledSkills)
      ? input.enabledSkills.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 50)
      : cur.enabledSkills;
    const enabledMcps = Array.isArray(input.enabledMcps)
      ? input.enabledMcps.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30)
      : cur.enabledMcps;

    assertNoSecret(JSON.stringify({ nextProfile, rules, notes, enabledSkills, enabledMcps }));

    const next = {
      profile: nextProfile,
      rules,
      notes,
      enabledSkills,
      enabledMcps,
      updatedAt: new Date().toISOString(),
    };
    fs.mkdirSync(DATA, { recursive: true });
    const tmp = `${MEM_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, MEM_FILE);
    return next;
  }

  function buildMemoryContext() {
    const m = readMemory();
    const lines = [];
    if (m.profile.name) lines.push(`사용자 호칭: ${m.profile.name}`);
    if (m.profile.tone) lines.push(`선호 응답 스타일: ${m.profile.tone}`);
    if (m.profile.city) lines.push(`기준 위치: ${m.profile.city}`);
    if (m.rules.length) lines.push(`비서 규칙:\n- ${m.rules.join('\n- ')}`);
    if (m.notes.length) lines.push(`기억 메모:\n- ${m.notes.slice(-10).join('\n- ')}`);
    if (m.enabledSkills.length) lines.push(`지정된 비서 스킬: ${m.enabledSkills.join(', ')}`);
    if (m.enabledMcps.length) lines.push(`지정된 비서 MCP: ${m.enabledMcps.join(', ')}`);
    return lines.join('\n');
  }

  async function getWeather({ lat, lon, city } = {}) {
    const mem = readMemory();
    const useLat = Number.isFinite(Number(lat)) ? Number(lat) : mem.profile.lat;
    const useLon = Number.isFinite(Number(lon)) ? Number(lon) : mem.profile.lon;
    const useCity = String(city || mem.profile.city || '서울');

    const qs = new URLSearchParams({
      latitude: String(useLat),
      longitude: String(useLon),
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: '3',
    });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${qs}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`날씨 조회 실패 (HTTP ${res.status})`);
    const d = await res.json();
    const cur = d.current || {};
    const daily = d.daily || {};
    const code = Number(cur.weather_code);
    return {
      ok: true,
      city: useCity,
      current: {
        tempC: cur.temperature_2m,
        feelsLikeC: cur.apparent_temperature,
        windKmh: cur.wind_speed_10m,
        condition: WMO_KO[code] || `코드 ${code}`,
      },
      today: {
        date: daily.time?.[0] || todayIsoLocal(),
        minC: daily.temperature_2m_min?.[0],
        maxC: daily.temperature_2m_max?.[0],
        rainProb: daily.precipitation_probability_max?.[0],
        condition: WMO_KO[Number(daily.weather_code?.[0])] || '',
      },
      forecast: Array.isArray(daily.time)
        ? daily.time.map((dt, idx) => ({
            date: dt,
            minC: daily.temperature_2m_min?.[idx],
            maxC: daily.temperature_2m_max?.[idx],
            rainProb: daily.precipitation_probability_max?.[idx],
            condition: WMO_KO[Number(daily.weather_code?.[idx])] || '',
          }))
        : [],
    };
  }

  async function buildBriefing({ calendarMod, gmailMod, naverMailMod } = {}) {
    const today = todayIsoLocal();
    const mem = readMemory();
    const sections = [];

    let weather = null;
    try {
      weather = await getWeather();
      sections.push(
        `[날씨 · ${weather.city}] 현재 ${weather.current.tempC}°C (${weather.current.condition}, 체감 ${weather.current.feelsLikeC}°C) · 오늘 ${weather.today.minC}~${weather.today.maxC}°C · 강수확률 ${weather.today.rainProb ?? '-'}%`,
      );
    } catch (e) {
      sections.push(`[날씨] 조회 실패 (${e.message})`);
    }

    let calItems = [];
    if (calendarMod) {
      try {
        const all = typeof calendarMod.allItems === 'function'
          ? calendarMod.allItems()
          : (calendarMod.parseTodo?.().items || []);
        calItems = all.filter((it) => {
          if (!it) return false;
          if (it.kind === 'task' && it.done) return false;
          if (it.date && it.date >= today) return true;
          return !it.date && it.kind === 'task';
        }).slice(0, 12);
      } catch {}
    }
    if (calItems.length) {
      const lines = calItems.slice(0, 8).map((it) => `- ${it.date || '기한없음'} · ${it.title || '(제목 없음)'}`);
      sections.push(`[일정 · 할 일 (${calItems.length}건)]\n${lines.join('\n')}`);
    } else {
      sections.push('[일정 · 할 일] 등록된 예정 일정이나 미완료 할 일이 없습니다.');
    }

    let gmailItems = [];
    if (gmailMod && gmailMod.status?.().connected) {
      try {
        const gm = await gmailMod.listMessages({ q: 'is:unread', maxResults: 5 });
        gmailItems = gm.items || [];
        if (gmailItems.length) {
          sections.push(`[Gmail 읽지 않은 메일 (${gmailItems.length}건)]\n${gmailItems.map((m) => `- ${m.subject} (${m.from})`).join('\n')}`);
        } else {
          sections.push('[Gmail] 읽지 않은 새 메일이 없습니다.');
        }
      } catch (e) {
        sections.push(`[Gmail] 조회 오류 (${e.message})`);
      }
    }

    let naverItems = [];
    if (naverMailMod && naverMailMod.status?.().connected) {
      try {
        const nm = await naverMailMod.listMessages({ limit: 5 });
        naverItems = nm.items || [];
        if (naverItems.length) {
          sections.push(`[네이버 메일 최근 (${naverItems.length}건)]\n${naverItems.map((m) => `- ${m.unread ? '[안읽음] ' : ''}${m.subject} (${m.from})`).join('\n')}`);
        } else {
          sections.push('[네이버 메일] 최근 메일이 없습니다.');
        }
      } catch (e) {
        sections.push(`[네이버 메일] 조회 오류 (${e.message})`);
      }
    }

    return {
      ok: true,
      generatedAt: new Date().toISOString(),
      date: today,
      memory: mem,
      weather,
      calendarCount: calItems.length,
      gmailCount: gmailItems.length,
      naverCount: naverItems.length,
      summaryText: sections.join('\n\n'),
    };
  }

  function createDocument({ title = '문서', format = 'md', content = '' } = {}) {
    const ext = String(format || 'md').toLowerCase().replace(/^\./, '');
    if (!['md', 'html', 'csv', 'txt'].includes(ext)) {
      throw new Error(`현재 내장 문서 생성은 md, html, csv, txt 형식을 지원합니다. (.${ext}는 별도 문서 패키지 필요)`);
    }
    const safeTitle = String(title || 'document').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'document';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `${stamp}_${safeTitle}.${ext}`;
    fs.mkdirSync(DOC_DIR, { recursive: true });
    const outPath = path.join(DOC_DIR, fileName);

    let body = String(content || '');
    if (ext === 'html' && !/<html[\s>]/i.test(body)) {
      const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
      body = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(safeTitle)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.65;color:#111827}pre{white-space:pre-wrap;background:#f3f4f6;padding:12px;border-radius:8px}</style></head><body><h1>${esc(safeTitle)}</h1><pre>${esc(body)}</pre></body></html>`;
    }
    fs.writeFileSync(outPath, body, 'utf8');
    return { ok: true, path: outPath, name: fileName, format: ext };
  }

  return {
    readMemory,
    saveMemory,
    buildMemoryContext,
    getWeather,
    buildBriefing,
    createDocument,
  };
}

module.exports = { createAssistantCore };
