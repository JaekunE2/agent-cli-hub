function requestedReportHeading(comment) {
  const match = String(comment || '').match(/(?:제목|h1)(?:을|를)?\s*[‘“"'「]([^’”"'」\r\n]{1,180})[’”"'」](?:으?로)?\s*(?:변경|수정|바꿔)/i);
  return match?.[1].trim() || '';
}

async function readHeadingVerification(response) {
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !(size > 0 && size <= 4 * 1024 * 1024)) {
    await response.body?.cancel();
    return null;
  }
  const text = await response.text();
  const inert = document.createElement('template');
  inert.innerHTML = text;
  const heading = inert.content.querySelector('h1');
  if (!heading || inert.content.querySelectorAll('h1').length !== 1) return null;
  const actual = heading.textContent.trim().slice(0, 180);
  heading.replaceChildren();
  const rest = inert.innerHTML;
  let digest = 2166136261;
  for (let i = 0; i < rest.length; i++) digest = Math.imul(digest ^ rest.charCodeAt(i), 16777619);
  return { actual, outside: digest >>> 0 };
}

function headingFailureRequest(run) {
  return [
    '보고서의 본문 제목만 아래 기대값으로 맞춰 주세요. 다른 요소는 원래대로 유지해 주세요.',
    quotePath(run.path),
    `기대 제목: ${run.criteria.expected}`,
    `실제 제목: ${run.evidence.actual}`,
    run.evidence.outsideChanged ? '본문 제목 밖도 변경됨' : '',
  ].filter(Boolean).join('\n');
}
