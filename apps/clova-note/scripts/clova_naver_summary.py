"""Generate through the Clova Note web UI and read its saved summary."""
import argparse
import sys
from urllib.parse import urlsplit

from clova_common import init_utf8_stdio
from clova_import import SessionExpired, _ms_to_clock, api_get, load_session, resolve_workspace
from clova_upload import HOME, REMOTE_ID, browser_context, open_browser, report, upload_session


def edited(item, key="text"):
    return (item.get("updated" + key[0].upper() + key[1:]) or item.get(key) or "").strip()


def summary_markdown(detail):
    annotation = detail.get("annotation") or {}
    sections = []
    brief = edited(annotation.get("summaryBrief") or {})
    if brief:
        sections.append("## 한 줄 요약\n\n" + brief)
    for title, key, list_key in [
        ("주요 주제", "summaryAgenda", "agendaList"),
        ("다음 할 일", "summaryRecommendedTask", "recommendedTaskList"),
    ]:
        lines = [edited(item) for item in (annotation.get(key) or {}).get(list_key, [])]
        if any(lines):
            sections.append(f"## {title}\n\n" + "\n".join("- " + line for line in lines if line))
    periods = []
    for item in annotation.get("summaryList") or []:
        clock = _ms_to_clock(item.get("start"))
        title = edited(item, "title")
        lines = item.get("updatedTextList") or item.get("textList") or []
        block = [f"### {clock} {title}".rstrip(), "", *("- " + text for text in lines if text)]
        periods.append("\n".join(block).rstrip())
    if periods:
        sections.append("## 시간대별 요약\n\n" + "\n\n".join(periods))
    if not sections:
        for item in annotation.get("templateSummaryList") or []:
            if item.get("content"):
                sections.append("## " + (item.get("summaryName") or "네이버 요약") + "\n\n" + item["content"])
    return "\n\n".join(sections)


def get_status(detail):
    return (detail.get("noteInfo", {}).get("summaryStatus") or {}).get("status") or "INIT"


def note_url(workspace, note):
    return f"{HOME}w/{workspace}/note-detail/{note}"


def create_summary(session, workspace, note, api_path):
    from playwright.sync_api import sync_playwright, TimeoutError as BrowserTimeout

    def accepted(response):
        url = urlsplit(response.url)
        return (url.hostname == "clovanote-api.naver.com" and response.request.method == "POST"
                and url.path == f"/v3/w/{workspace}/notes/{note}/annotation/summaries")

    with sync_playwright() as pw:
        browser = open_browser(pw)
        try:
            context = browser_context(browser, session)
            page = context.new_page()
            page.goto(note_url(workspace, note), wait_until="domcontentloaded", timeout=20000)
            tab = page.get_by_role("tab", name="요약", exact=True)
            tab.wait_for(timeout=15000)
            skip = page.locator(".introjs-skipbutton")
            if skip.is_visible():
                skip.click(timeout=3000)
            if tab.get_attribute("aria-selected") != "true":
                tab.press("Enter", timeout=5000)
            panel = page.locator("#note_annotation_tabpanel_summary")
            button = panel.get_by_role("button", name="요약", exact=True)
            with page.expect_response(accepted, timeout=12000) as pending:
                button.press("Enter", timeout=10000)
            response = pending.value
            if not response.ok or response.json().get("code") not in (0, None):
                raise RuntimeError("네이버가 요약 요청을 거부했습니다. 노트의 언어와 남은 요약 횟수를 확인하세요.")
            live = upload_session(session, response.request.headers)
            for _ in range(12):
                detail = api_get(live, api_path, retries=1)
                status = get_status(detail)
                if status == "DONE" or status in ("FAIL", "FAILED", "ERROR"):
                    return detail
                page.wait_for_timeout(4000)
            return detail
        except BrowserTimeout as err:
            raise RuntimeError("네이버 요약 요청을 확인하지 못했습니다. 네이버 노트에서 상태를 확인하세요.") from err
        finally:
            browser.close()


def main():
    init_utf8_stdio()
    parser = argparse.ArgumentParser()
    parser.add_argument("note")
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    if not REMOTE_ID.fullmatch(args.note):
        sys.exit("네이버 노트 식별자가 올바르지 않습니다.")
    try:
        session = load_session()
        if not session:
            raise RuntimeError("네이버 클로바노트에 먼저 로그인하세요.")
        workspace = resolve_workspace(session)
        api_path = f"/v2/w/{workspace}/notes/{args.note}"
        detail = api_get(session, api_path)
        status = get_status(detail)
        if status in ("INIT", "FAIL", "FAILED", "ERROR") and args.generate:
            if detail.get("noteInfo", {}).get("recognitionLanguage") != "ko":
                raise RuntimeError("네이버 AI 요약은 한국어로 전사한 노트에서 사용할 수 있습니다.")
            detail = create_summary(session, workspace, args.note, api_path)
            status = get_status(detail)
        if status in ("FAIL", "FAILED", "ERROR"):
            raise RuntimeError("네이버에서 요약이 완료되지 않았습니다. 네이버 노트에서 상태를 확인하세요.")
        markdown = summary_markdown(detail) if status == "DONE" else ""
        phase = "done" if markdown else ("missing" if status == "INIT" and not args.generate else "pending")
        report(ok=True, phase=phase, markdown=markdown, url=note_url(workspace, args.note))
    except SessionExpired:
        sys.exit("네이버 세션이 만료되었습니다. 다시 로그인한 뒤 요약을 확인하세요.")
    except Exception as err:
        sys.exit(str(err).splitlines()[0] if isinstance(err, RuntimeError) else "네이버 요약을 가져오지 못했습니다.")


if __name__ == "__main__":
    main()
