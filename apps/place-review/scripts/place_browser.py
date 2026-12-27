#!/usr/bin/env python3
"""Playwright-based Naver MYPlace review shell controlled by AI agents via Hub CLI."""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
from pathlib import Path

DEFAULT_URL = "https://m.place.naver.com/my"
CHECKIN_URL = "https://m.place.naver.com/my/checkin"
LOGIN_URL = "https://nid.naver.com/nidlogin.login?url=https%3A%2F%2Fm.place.naver.com%2Fmy"
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)
STEALTH_JS = "Object.defineProperty(navigator, 'webdriver', { get: () => undefined });"
LOGIN_HOST = "nid.naver.com"


def home_dir() -> Path:
    return Path(os.environ.get("PLACE_REVIEW_HOME") or (Path.home() / ".place-review"))


def profile_dir() -> Path:
    return home_dir() / "profile"


def artifacts_dir() -> Path:
    d = home_dir() / "artifacts"
    d.mkdir(parents=True, exist_ok=True)
    return d


def session_meta_path() -> Path:
    return home_dir() / "session.json"


def storage_state_path() -> Path:
    return home_dir() / "state.json"


def human_pause(low: float = 0.25, high: float = 0.7) -> None:
    time.sleep(random.uniform(low, high))


def launch_context(p, *, headless: bool):
    prof = profile_dir()
    prof.mkdir(parents=True, exist_ok=True)
    opts = dict(
        user_data_dir=str(prof),
        headless=headless,
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
        timezone_id="Asia/Seoul",
        user_agent=MOBILE_UA,
        args=["--disable-blink-features=AutomationControlled"],
    )
    last_err = None
    for channel in ("chrome", "msedge", None):
        try:
            ctx = p.chromium.launch_persistent_context(**(opts | ({"channel": channel} if channel else {})))
            ctx.add_init_script(STEALTH_JS)
            sp = storage_state_path()
            if sp.is_file():
                try:
                    existing = {c["name"] for c in ctx.cookies()}
                    if "NID_AUT" not in existing:
                        state = json.loads(sp.read_text(encoding="utf-8"))
                        if state.get("cookies"):
                            ctx.add_cookies(state["cookies"])
                except Exception:
                    pass
            return ctx
        except Exception as exc:
            last_err = exc
    raise last_err


def detect_gate(page) -> str | None:
    url = (page.url or "").lower()
    if LOGIN_HOST in url:
        return "login_required"
    try:
        body = (page.inner_text("body") or "")[:2000]
    except Exception:
        body = ""
    if "자동입력 방지" in body or "captcha" in body.lower():
        return "captcha_required"
    if "새로운 환경" in body and "로그인" in body:
        return "security_verification_required"
    if "로그인해주세요." in body:
        return "login_required"
    return None


def capture_snapshot(page, out_path: str | None = None, prefix: str = "snap", *, full_page: bool = True) -> dict:
    shot_path = Path(out_path) if out_path else (artifacts_dir() / f"{prefix}-{int(time.time() * 1000)}.png")
    shot_path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(shot_path), full_page=full_page)

    info = page.evaluate(
        """() => {
          const text = (el) => (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
          const vis = (el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return s.display !== 'none' && s.visibility !== 'hidden' && (r.width > 0 || r.height > 0);
          };
          const buttons = [...document.querySelectorAll('button, a[role="button"], [role="option"], label')]
            .filter(vis)
            .slice(0, 60)
            .map((el, i) => ({
              index: i,
              tag: el.tagName.toLowerCase(),
              text: text(el).slice(0, 80),
              ariaLabel: el.getAttribute('aria-label') || '',
              pressed: el.getAttribute('aria-pressed') || el.getAttribute('aria-selected') || '',
              disabled: !!el.disabled
            }));
          const inputs = [...document.querySelectorAll('input, textarea, [contenteditable="true"]')]
            .slice(0, 25)
            .map((el, i) => ({
              index: i,
              tag: el.tagName.toLowerCase(),
              type: el.getAttribute('type') || '',
              accept: el.getAttribute('accept') || '',
              placeholder: el.getAttribute('placeholder') || '',
              name: el.getAttribute('name') || '',
              visible: vis(el)
            }));
          return {
            title: document.title || '',
            textPreview: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1000),
            buttons,
            inputs
          };
        }"""
    )
    return {
        "url": page.url,
        "title": info.get("title", ""),
        "gate": detect_gate(page),
        "screenshot": str(shot_path),
        "textPreview": info.get("textPreview", ""),
        "buttons": info.get("buttons", []),
        "inputs": info.get("inputs", []),
    }


def open_page(ctx, url: str):
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto(url, wait_until="domcontentloaded", timeout=30000)
    try:
        page.wait_for_load_state("networkidle", timeout=6000)
    except Exception:
        pass
    dismiss_banners(page)
    human_pause(0.2, 0.5)
    return page


def dismiss_banners(page) -> None:
    for label in ("모바일 웹으로 볼게요",):
        try:
            btn = page.locator("button").filter(has_text=label)
            if btn.count() > 0 and btn.first.is_visible():
                btn.first.click()
                page.wait_for_timeout(300)
        except Exception:
            pass


def attach_files(page, files: list[str], *, role_hint: str = "receipt") -> dict:
    resolved = [str(Path(f).resolve()) for f in files]
    for f in resolved:
        if not Path(f).is_file():
            raise FileNotFoundError(f"파일을 찾을 수 없습니다: {f}")

    # Prefer explicit data-role/accept file inputs first, then any input[type=file].
    selectors = [
        f'input[type="file"][data-role="{role_hint}"]',
        f'input[type="file"][name*="{role_hint}"]',
        'input[type="file"][accept*="image"]',
        'input[type="file"]',
    ]
    for sel in selectors:
        loc = page.locator(sel)
        if loc.count() > 0:
            target = loc.first if role_hint != "photo" or loc.count() == 1 else loc.nth(1)
            target.set_input_files(resolved if len(resolved) > 1 else resolved[0])
            if role_hint == "receipt":
                for _ in range(30):
                    page.wait_for_timeout(500)
                    body = ""
                    try:
                        body = page.inner_text("body") or ""
                    except Exception:
                        pass
                    if "status=scanning" not in (page.url or "") and "읽어오는 중" not in body:
                        break
            human_pause(0.4, 0.8)
            return {"attached": resolved, "selector": sel}

    # Fallback: click an upload trigger button and intercept filechooser.
    trigger_texts = (
        ["영수증 첨부", "영수증 등록", "영수증 선택", "영수증 인증"]
        if role_hint == "receipt"
        else ["사진 첨부", "사진 추가", "이미지 첨부", "사진 선택"]
    )
    for label in trigger_texts:
        btn = page.get_by_text(label, exact=False)
        if btn.count() > 0:
            with page.expect_file_chooser(timeout=8000) as fc:
                btn.first.click()
            fc.value.set_files(resolved if len(resolved) > 1 else resolved[0])
            human_pause(0.4, 0.8)
            return {"attached": resolved, "trigger": label}

    raise RuntimeError(f"파일 업로드 입력창({role_hint})을 찾지 못했습니다.")


def choose_tags(page, tags: list[str]) -> dict:
    selected, missing = [], []
    for tag in tags:
        t = tag.strip()
        if not t:
            continue
        loc = page.locator("button, [role='option'], label, a").filter(has_text=t)
        if loc.count() == 0:
            missing.append(t)
            continue
        el = loc.first
        already = (el.get_attribute("aria-pressed") or el.get_attribute("aria-selected") or "").lower() == "true"
        if not already:
            try:
                already = el.evaluate(
                    """(node) => {
                      const id = node.getAttribute('for');
                      const inp = id ? document.getElementById(id) : node.querySelector('input');
                      return !!(inp && inp.checked);
                    }"""
                )
            except Exception:
                pass
        if not already:
            try:
                el.evaluate("(node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })")
                el.click(timeout=3000)
            except Exception:
                el.evaluate("(node) => { node.scrollIntoView({ block: 'center', inline: 'nearest' }); node.click(); }")
            human_pause(0.15, 0.35)
        selected.append(t)
    return {"selected": selected, "missing": missing}


def select_rating(page, rating: int) -> dict | None:
    btn = page.locator(f'button[aria-label="{rating}점"]')
    if btn.count() == 0:
        return None
    try:
        btn.first.evaluate("(node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })")
        btn.first.click(timeout=3000)
    except Exception:
        btn.first.evaluate("(node) => { node.scrollIntoView({ block: 'center', inline: 'nearest' }); node.click(); }")
    human_pause(0.15, 0.35)
    return {"rating": rating}


def advance_step_if_needed(page) -> dict | None:
    if page.locator('textarea, [contenteditable="true"]').count() > 0:
        return None
    nxt = page.locator("button").filter(has_text="다음")
    if nxt.count() > 0 and not nxt.first.is_disabled():
        nxt.first.evaluate("(node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })")
        try:
            nxt.first.click(timeout=3000)
        except Exception:
            nxt.first.evaluate("(node) => { node.scrollIntoView({ block: 'center', inline: 'nearest' }); node.click(); }")
        human_pause(0.8, 1.4)
        try:
            page.wait_for_load_state("networkidle", timeout=6000)
        except Exception:
            pass
        return {"advanced": "다음"}
    return None


def write_review_text(page, text: str) -> dict:
    for sel in ['textarea', '[contenteditable="true"]']:
        loc = page.locator(sel)
        if loc.count() > 0:
            el = loc.first
            el.evaluate("(node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })")
            try:
                el.fill(text, force=True)
            except Exception:
                el.evaluate("(node) => node.focus()")
                page.keyboard.insert_text(text)
            human_pause(0.2, 0.5)
            return {"length": len(text), "selector": sel}
    raise RuntimeError("리뷰 입력창(textarea 또는 contenteditable)을 찾지 못했습니다.")


def open_written_review(page, place_name: str | None = None) -> dict:
    if "/reviewfeed" not in (page.url or ""):
        if DEFAULT_URL not in (page.url or ""):
            page = open_page(page.context, DEFAULT_URL)
        row = (
            page.locator("li, div")
            .filter(has_text=place_name)
            .filter(has=page.locator("button", has_text="내 리뷰"))
            .last
            if place_name
            else page.locator("li, div").filter(has=page.locator("button", has_text="내 리뷰")).first
        )
        if row.count() > 0:
            row.locator("button", has_text="내 리뷰").first.click()
            page.wait_for_timeout(2000)
    if place_name:
        target = page.locator("li, article, div").filter(has_text=place_name).filter(has_text="방문일").last
        if target.count() > 0:
            target.evaluate("(n) => n.scrollIntoView({ block: 'center', inline: 'nearest' })")
            page.wait_for_timeout(400)
    return {"reviewFeedUrl": page.url}


def click_submit(page) -> dict:
    for label in ["등록하기", "리뷰 등록", "작성 완료", "등록", "완료"]:
        btn = page.locator("button, input[type='submit']").filter(has_text=label)
        if btn.count() > 0:
            try:
                btn.first.evaluate("(node) => node.scrollIntoView({ block: 'center', inline: 'nearest' })")
                btn.first.click(timeout=3000)
            except Exception:
                btn.first.evaluate("(node) => { node.scrollIntoView({ block: 'center', inline: 'nearest' }); node.click(); }")
            for _ in range(16):
                page.wait_for_timeout(500)
                if "/review/new/" not in (page.url or ""):
                    break
            return {"clicked": label}
    raise RuntimeError("등록 버튼을 찾지 못했습니다.")


def confirm_visit_place(page, visit_date: str | None = None, visit_time: str | None = None) -> dict | None:
    confirm_btn = page.locator("button").filter(has_text="이 장소가 맞아요")
    if confirm_btn.count() == 0:
        return None
    if visit_date:
        d_in = page.locator('input[type="date"]')
        if d_in.count() > 0:
            d_in.first.fill(visit_date)
    if visit_time:
        t_in = page.locator('input[type="time"]')
        if t_in.count() > 0:
            t_in.first.fill(visit_time)
            human_pause(0.2, 0.4)
    if not confirm_btn.first.is_disabled():
        confirm_btn.first.click()
        human_pause(0.8, 1.4)
        try:
            page.wait_for_load_state("networkidle", timeout=6000)
        except Exception:
            pass
        return {"confirmedPlace": True, "visitTime": visit_time}
    return {"confirmedPlace": False, "reason": "visit_time_required"}


def cmd_status(_args) -> dict:
    prof = profile_dir()
    meta_file = session_meta_path()
    meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.is_file() else {}
    return {
        "ok": True,
        "home": str(home_dir()),
        "profileExists": prof.is_dir(),
        "seeded": bool(meta.get("seededAt")),
        "seededAt": meta.get("seededAt"),
        "lastUrl": meta.get("lastUrl"),
    }


def cmd_seed_login(args) -> dict:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        ctx = launch_context(p, headless=False)
        page = open_page(ctx, LOGIN_URL)
        deadline = time.time() + args.timeout
        logged_in = False
        while time.time() < deadline:
            if not ctx.pages:
                break
            cur = page.url or ""
            cookies = {c["name"] for c in ctx.cookies()}
            if "NID_AUT" in cookies and "NID_SES" in cookies and LOGIN_HOST not in cur:
                try:
                    page.wait_for_load_state("domcontentloaded", timeout=5000)
                    body = page.inner_text("body") or ""
                    if "로그인해주세요." not in body:
                        logged_in = True
                        break
                except Exception:
                    pass
            time.sleep(1.0)
        if logged_in:
            time.sleep(1.5)
            meta = {"seededAt": int(time.time() * 1000), "lastUrl": page.url}
            home_dir().mkdir(parents=True, exist_ok=True)
            ctx.storage_state(path=str(storage_state_path()))
            session_meta_path().write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        shot = capture_snapshot(page, args.out, "seed") if ctx.pages else {}
        ctx.close()
        return {"ok": logged_in, "loggedIn": logged_in, **shot}


def try_auto_login(ctx, page, target_url: str) -> tuple[bool, str | None]:
    naver_id = (os.environ.get("NAVER_ID") or "").strip()
    naver_pw = os.environ.get("NAVER_PW") or ""
    if not naver_id or not naver_pw:
        return False, "NAVER_ID 또는 NAVER_PW 환경변수 없음"

    id_sel = (os.environ.get("NAVER_ID_SELECTOR") or "input[name='id']:visible, #id:visible").strip()
    pw_sel = (os.environ.get("NAVER_PW_SELECTOR") or "input[name='pw']:visible, #pw:visible").strip()
    btn_sel = (os.environ.get("NAVER_LOGIN_BTN_SELECTOR") or "#log\\.login, button[type='submit']").strip()
    keep_login = (os.environ.get("NAVER_KEEP_LOGIN") or "true").strip().lower() not in ("0", "false", "no")

    try:
        if not page.url.startswith(f"https://{LOGIN_HOST}/"):
            page.goto(LOGIN_URL, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(800)

        if not page.url.startswith(f"https://{LOGIN_HOST}/"):
            return False, "네이버 로그인 페이지를 확인할 수 없습니다."

        id_loc = page.locator(id_sel).first
        pw_loc = page.locator(pw_sel).first
        if id_loc.count() == 0 or pw_loc.count() == 0:
            return False, f"입력 엘리먼트 미발견 ({id_sel} / {pw_sel})"

        id_loc.click(timeout=5000)
        id_loc.fill(naver_id, timeout=5000)
        pw_loc.click(timeout=5000)
        pw_loc.fill(naver_pw, timeout=5000)

        if keep_login:
            keep_loc = page.locator("input[name='nvlong'], #keep").first
            if keep_loc.count() > 0:
                try:
                    if not keep_loc.is_checked():
                        keep_loc.check(force=True)
                except Exception:
                    pass

        btn_loc = page.locator(btn_sel).first
        if btn_loc.count() > 0:
            btn_loc.click(timeout=5000)
        else:
            role_btn = page.get_by_role("button", name="로그인").first
            if role_btn.count() > 0:
                role_btn.click(timeout=5000)
            else:
                pw_loc.press("Enter")

        deadline = time.time() + 8.0
        while time.time() < deadline:
            cur = (page.url or "").lower()
            cookies = {c["name"] for c in ctx.cookies()}
            if "NID_AUT" in cookies and "NID_SES" in cookies and LOGIN_HOST not in cur:
                home_dir().mkdir(parents=True, exist_ok=True)
                ctx.storage_state(path=str(storage_state_path()))
                session_meta_path().write_text(
                    json.dumps({"seededAt": int(time.time() * 1000), "lastUrl": page.url}, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                if target_url and target_url != page.url:
                    page.goto(target_url, wait_until="domcontentloaded", timeout=20000)
                    page.wait_for_timeout(1000)
                return True, None
            g = detect_gate(page)
            if g in ("captcha_required", "security_verification_required"):
                return False, f"추가 인증 필요: {g}"
            page.wait_for_timeout(400)
        return False, "로그인 제출 후 쿠키 미확보 (타임아웃 또는 캡차/오류)"
    except Exception as exc:
        return False, f"자동 로그인 예외: {type(exc).__name__}"


def with_page(args, fn):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        ctx = launch_context(p, headless=not args.headed)
        try:
            target_url = args.url or DEFAULT_URL
            page = open_page(ctx, target_url)
            gate = detect_gate(page)
            auto_note = None
            if gate == "login_required":
                ok, auto_note = try_auto_login(ctx, page, target_url)
                if ok:
                    gate = detect_gate(page)
            if gate:
                snap = capture_snapshot(page, args.out, "gate")
                res = {"ok": False, "error": f"차단/인증 필요({gate}). seed-login을 먼저 진행하세요.", **snap}
                if auto_note:
                    res["autoLoginNote"] = auto_note
                return res
            return fn(page)
        finally:
            ctx.close()


def cmd_snapshot(args) -> dict:
    return with_page(args, lambda page: {"ok": True, **capture_snapshot(page, args.out, "snap")})


def cmd_upload_receipt(args) -> dict:
    if not args.url or args.url == DEFAULT_URL:
        args.url = CHECKIN_URL

    def run(page):
        res = attach_files(page, [args.receipt], role_hint="receipt")
        if args.visit_date or args.visit_time:
            c = confirm_visit_place(page, args.visit_date, args.visit_time)
            if c:
                res["visitConfirm"] = c
        return {"ok": True, **res, **capture_snapshot(page, args.out, "receipt")}

    return with_page(args, run)


def cmd_upload_photos(args) -> dict:
    def run(page):
        res = attach_files(page, args.photos, role_hint="photo")
        return {"ok": True, **res, **capture_snapshot(page, args.out, "photos")}

    return with_page(args, run)


def cmd_select_tags(args) -> dict:
    tags = [t.strip() for t in args.tags.split(",") if t.strip()]

    def run(page):
        res = choose_tags(page, tags)
        return {"ok": True, **res, **capture_snapshot(page, args.out, "tags")}

    return with_page(args, run)


def cmd_fill_review(args) -> dict:
    def run(page):
        res = write_review_text(page, args.text)
        return {"ok": True, **res, **capture_snapshot(page, args.out, "draft")}

    return with_page(args, run)


def cmd_submit(args) -> dict:
    def run(page):
        res = click_submit(page)
        if "m.place.naver.com" in (page.url or ""):
            res.update(open_written_review(page, getattr(args, "place", None)))
        return {"ok": True, **res, **capture_snapshot(page, args.out, "submitted", full_page=False)}

    return with_page(args, run)


def cmd_view_review(args) -> dict:
    def run(page):
        res = open_written_review(page, args.place)
        return {"ok": True, **res, **capture_snapshot(page, args.out, "review", full_page=False)}

    return with_page(args, run)


def cmd_run_flow(args) -> dict:
    if args.receipt and (not args.url or args.url == DEFAULT_URL):
        args.url = CHECKIN_URL

    def run(page):
        steps = {}
        if args.receipt:
            steps["receipt"] = attach_files(page, [args.receipt], role_hint="receipt")
            c = confirm_visit_place(page, args.visit_date, args.visit_time)
            if c:
                steps["visitConfirm"] = c
        if args.rating:
            r = select_rating(page, args.rating)
            if r:
                steps["rating"] = r
        if args.tags:
            tags = [t.strip() for t in args.tags.split(",") if t.strip()]
            steps["tags"] = choose_tags(page, tags)
        if args.photos or args.text or args.submit:
            adv = advance_step_if_needed(page)
            if adv:
                steps["advance"] = adv
        if args.photos:
            steps["photos"] = attach_files(page, args.photos, role_hint="photo")
        if args.text:
            steps["review"] = write_review_text(page, args.text)
        if args.submit:
            steps["submit"] = click_submit(page)
            if "m.place.naver.com" in (page.url or ""):
                steps["reviewView"] = open_written_review(page, getattr(args, "place", None))
        return {"ok": True, "steps": steps, **capture_snapshot(page, args.out, "result", full_page=not args.submit)}

    return with_page(args, run)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Naver Place Review Playwright shell")
    sub = p.add_subparsers(dest="cmd", required=True)

    def add_common(sp):
        sp.add_argument("--url", default=DEFAULT_URL)
        sp.add_argument("--out", default=None)
        sp.add_argument("--headed", action="store_true")

    sub.add_parser("status")

    s_seed = sub.add_parser("seed-login")
    s_seed.add_argument("--timeout", type=int, default=240)
    s_seed.add_argument("--out", default=None)

    add_common(sub.add_parser("snapshot"))

    s_rec = sub.add_parser("upload-receipt")
    s_rec.add_argument("--receipt", required=True)
    s_rec.add_argument("--visit-date", default=None)
    s_rec.add_argument("--visit-time", default=None)
    add_common(s_rec)

    s_pho = sub.add_parser("upload-photos")
    s_pho.add_argument("--photos", nargs="+", required=True)
    add_common(s_pho)

    s_tag = sub.add_parser("select-tags")
    s_tag.add_argument("--tags", required=True)
    add_common(s_tag)

    s_fill = sub.add_parser("fill-review")
    s_fill.add_argument("--text", required=True)
    add_common(s_fill)

    add_common(sub.add_parser("submit"))

    s_view = sub.add_parser("view-review")
    s_view.add_argument("--place", default=None)
    add_common(s_view)

    s_flow = sub.add_parser("run-flow")
    s_flow.add_argument("--receipt", default=None)
    s_flow.add_argument("--visit-date", default=None)
    s_flow.add_argument("--visit-time", default=None)
    s_flow.add_argument("--rating", type=int, default=5)
    s_flow.add_argument("--photos", nargs="*", default=None)
    s_flow.add_argument("--tags", default="")
    s_flow.add_argument("--text", default="")
    s_flow.add_argument("--submit", action="store_true")
    add_common(s_flow)
    return p


def main() -> int:
    args = build_parser().parse_args()
    handlers = {
        "status": cmd_status,
        "seed-login": cmd_seed_login,
        "snapshot": cmd_snapshot,
        "upload-receipt": cmd_upload_receipt,
        "upload-photos": cmd_upload_photos,
        "select-tags": cmd_select_tags,
        "fill-review": cmd_fill_review,
        "submit": cmd_submit,
        "view-review": cmd_view_review,
        "run-flow": cmd_run_flow,
    }
    try:
        res = handlers[args.cmd](args)
    except Exception as exc:
        res = {"ok": False, "error": str(exc)}
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
