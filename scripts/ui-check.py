"""Offline Edge UI snapshots. Run from any directory."""
import argparse
import base64
import difflib
import json
import re
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ui-check"
SIZES = [(844, 390), (667, 375), (932, 430)]
IDS = ["nakata-ssr", "ogata-sr", "yamaguchi-sr", "usukura-sr", "sugai-ssr-w1"]  # 限定の札も一覧に出す
SAVE = dict(v=1, stones=1000, roster={i: {} for i in IDS}, teams=[IDS[:3]], gifts=['bd-naoto-2026'],
            loginBonus=dict(count=3, last='2099-01-01'),
            tower=dict(best=3, cleared=[1, 2, 3]), mpRefunded=True, defFocRefunded=True, awakenRefunded=True,
            cosmetics=dict(owned=['t-w1-breaker'], equip=dict(title='t-w1-breaker')))  # 称号: 上の帯の札が3行になる

SAVE['roster']['nakata-ssr']['deep'] = [
    dict(rank='R', stat='hp'), dict(rank='SR', stat='atk'), dict(rank='SSR', stat='spd'),
    None, None, None, None, None, dict(rank='SSR', kind='crit'), None,
]

# Each row continues from the previous one. Plain words are button IDs.
ROUTES = [
    ("home", "boot home-profile back btn-news back btn-home-feedback back btn-friends fr-back"),
    ("friendpop", "btn-friends frhead unfriend no fr-back"),
    ("team", "btn-home-teams hold close-detail arrow"),
    ("exchange", "home-event exchange arrow arrow"),
    ("menu", "btn-home-menu btn-profile back btn-news-menu back btn-friends-menu fr-back"),
    ("panels", "btn-items back btn-rules back btn-settings back btn-credits back btn-feedback back btn-data back menu-close"),
    ("shop", "btn-home-menu btn-shop home shop upgrade"),
    ("upgrade", "up-teams arrow up-stones arrow"),
    ("roster", "up-roster roster-managers roster-characters card deep menu-btn menu-close arrow arrow arrow"),
    ("arena", "arena arena-friends fr-back arena-event arrow"),
    ("tour", "arena-tour tr-make tour-run tr-play tr-back tr-back"),
    ("practice", "arena-cpu practice-teams arrow btn-practice surrender yes leave arrow"),
    ("tower", "arena-tower edit arrow challenge surrender yes leave arrow"),
    ("raid", "arena-event raid surrender yes leave arrow"),
    ("invite", "home invite lobby-cancel"),
    ("gacha", "unformed gacha gacha-1 ok flip gacha-result-teams arrow"),
    ("reenter", "home upgrade"),
    ("replace", "up-roster card deep menu-btn btn-data paste data-import ok back menu-close"),
    ("account", "account"),
    ("login-bonus", "login-bonus"),
]
BUTTONS = {
    **{i: f'[data-tab="{i}"]:visible' for i in 'upgrade gacha home shop arena'.split()},
    "back": ".screen:visible .back", "arrow": "#topbar-back",
    "exchange": '#event button:text("交換所")', "card": ".cs-card",
    "deep": ".cs-act.primary", "hold": "#teams-slots button", "close-detail": ".cd-x",
    "edit": '#tower button:text("編成を変える")', "challenge": "#tower .p-start",
    "raid": ".ev-go", "frhead": ".fr-head", "unfriend": '.n-modal-foot button:text("解除")', "no": '.n-modal-foot button:text("いいえ")', "ok": ".n-modal-foot .primary",
    "surrender": ".give-up", "yes": "#battle .danger",
    "leave": '#battle button:has-text("もどる")',
    "tr-make": '#tournament button:text("大会を作る")', "tr-play": "#tournament .tr-next button", "tr-back": "#tournament .tr-back",
}
# 大会の画面は1つの section の中で見た目が変わる。押した後に出る見た目と、その撮影の名前
TOUR_VIEWS = {"tr-make": ("tour-lobby", "#tournament.tr-lobby .tr-player"),
              "tour-run": ("tour-board", "#tournament.tr-board .tr-match"),
              "tr-play": ("tour-pick", "#tournament.tr-pick .tr-char")}

# Only the in-memory HTTP responses are patched. Fail loudly if startup changes.
FIREBASE_STUBS = {
    "sendFeedback(data)": "return;",
    "connect()": "return { uid: 'me', google: false };",
    "getProfile(uid)": """
        return ({
            me: { name: 'にょもも', code: 'ABCDEFGH' },
            a: { name: 'みずき', seen: Date.now(), last: Date.now(),
                 pub: { icon: 'nakata-ssr', rank: 24, title: 'ブレイクスルーの覇者たち', comment: '対戦よろしく！' } },
            b: { name: 'そら', seen: 0, last: Date.now() - 3 * 3600000,
                 pub: { icon: 'ogata-sr', rank: 15, comment: 'お気に入りの編成で遊んでいます' } },
            c: { name: 'かえで', seen: 0, pub: { icon: 'yamaguchi-sr', rank: 7 } },
        })[uid] || null;
    """,
    "friendIds()": "return ['a', 'b', 'c'].map(uid => ({ uid }));",
    "isMutual(fid)": "return true;",
    "requests()": "return [];",
    "watchInvites(cb)": "cb([]); return () => {};",
    "watchInvite(id, cb)": "return () => {};",
    "lookupCode(code)": "return null;",
    "claimCode(code)": "return true;",
    "linkGoogle(intent, code)": "return {};",
    "switchTo(cred)": "return;",
    "saveProfile(data, stamp = [])": "return;",
    "addFriend(fid, code, myName)": "return;",
    "acceptRequest(fid)": "return;",
    "declineRequest(fid)": "return;",
    "removeFriend(fid)": "return;",
    "setInvite(id, state)": "return;",
    "dropInvite(id)": "return;",
    "sendInvite({ to, room, deep, turn = {} })": "return 'invite';",
    "addResult(pair, { winner })": "return;",
    # 大会(9人・3組)。作ると待合、tourStart() で始まって対戦表になる
    "createTour(name)": "return 'QWERTY';",
    "watchTour(code, cb, onError = () => {})": """
        const players = { me: 'にょもも', a: 'みずき', b: 'そら', c: 'かえで', d: 'はると', e: 'ゆい', f: 'そうた', g: 'めい', h: 'りく' };
        const tour = state => ({ code, owner: 'me', at: 0, state, players, seed: 7,
            groups: state === 'open' ? null : [['me', 'a', 'b'], ['c', 'd', 'e'], ['f', 'g', 'h']] });
        cb(tour('open'));
        window.tourStart = () => cb(tour('running'));
        return () => {};
    """,
    "watchMatches(code, cb, onError = () => {})": """
        const win = (a, b, w, ta, tb) => ({ a, b, result: { winner: w, teams: { [a]: ta, [b]: tb },
            kills: { [a]: w === a ? 3 : 1, [b]: w === b ? 3 : 1 }, hp: { [a]: w === a ? 120 : 0, [b]: w === b ? 90 : 0 } } });
        cb({
            'g0-a-b': win('a', 'b', 'a', ['nakata-ssr', 'ogata-ssr', 'sugai-sr'], ['kinpara-ssr', 'naoto-ssr', 'ogata-sr']),
            'g0-me-b': win('me', 'b', 'me', ['sugai-ssr-w1', 'yamaguchi-ssr', 'nakata-sr'], ['usukura-ssr', 'kazuma-ssr', 'matsumura-sr']),
            'g1-c-d': { a: 'c', b: 'd', result: { winner: 'c', forfeit: true } },
            'g1-d-e': { a: 'd', b: 'e', room: 'ABCD', at: Date.now() },
            'g2-f-g': { a: 'f', b: 'g', waiting: Date.now(), at: Date.now() },
        });
        return () => {};
    """,
    "setMatchWaiting(code, mid, { a, b }, on)": "return;",
    "finishTour(code)": "return;",
    "setTourTurn(code, turn)": "return;",
    "getTourTurn(code)": "return { app: '', key: '' };",
}

PATCHES = {
    "/src/main.js": ("cloud.start(preview);", """
        $('boot-title').remove();
        $('app').inert = false;
        enterGame();
        window.showAccount = cloud.gate;
    """),
    "/src/ui/account-screen.js": ("    start,", "    gate, start,"),
    "/src/net/firebase.js": [
        (head, head + " " + stub)
        for signature, stub in FIREBASE_STUBS.items()
        for head in ["export async function " + signature + " {"]
    ],
    "/src/net/peer.js": ("export function loadPeer() {",
                         "export function loadPeer() { return new Promise(() => {});"),
}


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # parallel module requests on Windows


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def __init__(self, *args):
        super().__init__(*args, directory=str(ROOT))

    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path not in PATCHES:
            return super().do_GET()
        patches = PATCHES[path]
        source = (ROOT / path[1:]).read_text(encoding="utf8")
        for old, new in patches if isinstance(patches, list) else [patches]:
            if source.count(old) != 1:
                return self.send_error(500, "Check UI fixture patch")
            source = source.replace(old, new, 1)
        body = source.encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Type", "text/javascript")
        self.end_headers()
        self.wfile.write(body)


INIT = """
let seed = 42, now = Date.parse('2026-12-21T12:00:00+09:00');   // イベント w1 の開催中(12/20〜24)
document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
    document.head.append(style);
});
Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
Date.now = () => now;
window.stepClock = () => now += 400;
const save = SAVE_JSON;
if (location.search === '?login-bonus') save.loginBonus.last = '';
if (location.search === '?unformed') save.teams = [];
save.managers = ['fukase', 'fukase', 'fukase', 'fukase'];
localStorage.clear();
localStorage.setItem('cb-save2', JSON.stringify(save));
"""
STATE = """() => ({
    screen: [...document.querySelectorAll('section.screen')].filter(e=>e.checkVisibility()).map(e=>e.id),
    tab: document.querySelector('#tabbar .on')?.dataset.tab ?? null,
    back: document.querySelector('#topbar-back').checkVisibility(),
    title: document.querySelector('#topbar-title').innerText
})"""

# 文字のはみ出しを探す(2026-12-25)。省略記号(…)で切ると決めた所と、スクロールする箱の中は数えない
OVERFLOW = """() => {
    const out = [], vw = innerWidth, vh = innerHeight;
    const scrolls = e => { for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return true; } return false; };
    for (const e of document.querySelectorAll('body *')) {
        if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const name = (e.id ? '#' + e.id : e.tagName.toLowerCase()) + [...e.classList].map(c => '.' + c).join('');
        const text = e.textContent.trim().slice(0, 30);
        const add = (kind, px) => out.push({ kind, name, text, px: Math.round(px) });
        if (cs.textOverflow !== 'ellipsis' && !/visible|auto|scroll/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) add('clip-x', e.scrollWidth - e.clientWidth);
        if (cs.overflowY === 'hidden' && cs.webkitLineClamp === 'none' && e.scrollHeight > e.clientHeight + 2) add('clip-y', e.scrollHeight - e.clientHeight);
        const off = Math.max(r.right - vw, r.bottom - vh, -r.left, -r.top);
        if (off > 1 && !scrolls(e)) add('offscreen', off);
        const parent = e.parentElement, pr = parent?.getBoundingClientRect();
        if (pr && cs.position !== 'absolute' && getComputedStyle(parent).overflowX === 'visible') {
            const poke = Math.max(r.right - pr.right, pr.left - r.left);
            if (poke > 2) add('poke', poke);
        }
    }
    return out;
}"""
PROBE_SIZES = [(568, 320)]   # 撮らずに、はみ出しだけ調べる寸法(小さい端末)


def act(page, step, url):
    page.evaluate("stepClock()")  # pass the 350ms guard without sleeping
    if step == "boot":
        return
    if step == "account":
        page.evaluate("showAccount()")
    elif step == "invite":
        page.evaluate("location.hash='room=ABCD'")
        page.wait_for_selector("#lobby:visible")
    elif step == "login-bonus":
        page.goto(url + "?login-bonus")
        page.wait_for_selector('.lb-day.today:nth-child(4) img[src="assets/ui/shard-64.png"]')
    elif step == "unformed":
        page.goto(url + "?unformed")
        page.wait_for_function("!!window.showAccount")
    elif step == "flip":
        page.locator(".gr-deck").click()
        page.locator("#gacha-results .gr-slot[tabindex]").first.click()
        page.wait_for_function("""() => {
            document.querySelector('.ssr-show .gr-skip')?.click();
            return document.querySelector('.gr-slot.open, .gr-foot:not(.off)');
        }""")
        if page.locator(".gr-slot:not(.open)").count():
            page.locator("#gacha-skip").click()
        page.locator("#gacha-result-ov .gr-foot").wait_for()
    elif step == "tour-run":
        page.evaluate("tourStart()")
    elif step == "paste":
        data = json.dumps(dict(SAVE, roster={}, teams=[])).encode()
        page.fill("#data-text", "CB1:" + base64.b64encode(data).decode())
    else:
        page.locator(BUTTONS.get(step, "#" + step)).first.click(delay=550 if step == "hold" else 0)
    if step in TOUR_VIEWS:
        page.wait_for_selector(TOUR_VIEWS[step][1])
        if step == "btn-credits":
            page.wait_for_function("document.querySelector('#credits-text').textContent !== '読み込み中…'")


def capture(page, folder, name, found):
    for w, h in SIZES:
        page.set_viewport_size(dict(width=w, height=h))
        page.mouse.move(0, 0)
        page.evaluate("""async () => {
            await new Promise(requestAnimationFrame);
            await document.fonts.ready;
            await Promise.all([...document.images].filter(i=>i.checkVisibility())
                .map(i=>i.decode().catch(()=>{})));
            // Repaint the entire viewport after resize, including rounded clips.
            document.documentElement.style.visibility = 'hidden';
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            document.documentElement.style.visibility = '';
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
        }""")
        page.screenshot(path=folder / f"{name}-{w}x{h}.png", animations="disabled")
        found[f"{name}-{w}x{h}"] = page.evaluate(OVERFLOW)
    for w, h in PROBE_SIZES:
        page.set_viewport_size(dict(width=w, height=h))
        page.evaluate("async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); }")
        found[f"{name}-{w}x{h}"] = page.evaluate(OVERFLOW)
    page.set_viewport_size(dict(width=844, height=390))


def run(browser, folder, url):
    shots = folder / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    page = browser.new_page(viewport=dict(width=844, height=390), reduced_motion="reduce",
                            service_workers="block", locale="ja-JP", timezone_id="Asia/Tokyo")
    page.set_default_timeout(15000)
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    errors, nav, seen, overflow = [], [], set(), {}
    page.on("console", lambda m: errors.append(m.text.replace(url, "/")) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e).replace(url, "/")))
    page.add_init_script(script=INIT.replace("SAVE_JSON", json.dumps(SAVE)))
    page.goto(url)
    page.wait_for_function("!!window.showAccount")
    overlays = {"hold": "detail", "gacha-1": "confirm", "ok": "result", "flip": "result-open", "frhead": "friend", "unfriend": "unfriend"}
    for route, steps in ROUTES:
        for step in steps.split():
            try:
                act(page, step, url)
                state = page.evaluate(STATE)
                name, = state["screen"]
                if step in ("roster-managers", "login-bonus"):
                    name = step
                elif route == "tour" and step in TOUR_VIEWS:
                    name = TOUR_VIEWS[step][0]
                elif step == "hold" or route in ("gacha", "friendpop") and step in overlays:
                    name = overlays[step]
                    page.wait_for_selector(dict(detail=".cd-overlay", confirm=".confirmation",
                                                result="#gacha-result-ov", **{"result-open": "#gacha-result-ov .gr-foot"}, friend=".n-modal-box", unfriend=".confirmation")[name])
                if name not in seen:
                    capture(page, shots, name, overflow)
                    seen.add(name)
                nav.append(dict(route=route, step=step, **state, errors=errors.copy()))
                errors.clear()
            except Exception:
                print(route, step, page.evaluate(STATE), errors, page.locator("body").inner_text()[-300:])
                raise
    expected = set(page.locator("section.screen").evaluate_all("es=>es.map(e=>e.id)")) | set(overlays.values()) | {"login-bonus", "roster-managers"} | {v for v, _ in TOUR_VIEWS.values()}
    if seen != expected:
        raise ValueError(expected ^ seen)
    (folder / "nav.json").write_text(json.dumps(nav, ensure_ascii=False, indent=2), encoding="utf8")
    overflow = {k: v for k, v in overflow.items() if v}
    (folder / "overflow.json").write_text(json.dumps(overflow, ensure_ascii=False, indent=1), encoding="utf8")
    print(len(ROUTES), "routes,", len(nav), "steps,", len(seen)*3, "shots")
    for shot, items in overflow.items():
        for i in items:
            print("overflow", shot, i["kind"], i["name"], i["text"], f'{i["px"]}px')


PIXELS = """async pair => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    function read(encoded) {
        const bytes = Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
        return createImageBitmap(new Blob([bytes], {type:'image/png'}));
    }
    const images = await Promise.all(pair.map(read));
    const w = canvas.width = Math.max(...images.map(i=>i.width));
    const h = canvas.height = Math.max(...images.map(i=>i.height));
    const [a,b] = images.map(img=>{
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(img,0,0);
        const pixels = new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer);
        img.close();
        return pixels;
    });
    const diff = ctx.getImageData(0,0,w,h);
    let count = 0;
    for(let i=0;i<a.length;i++) {
        if(a[i]===b[i]) continue;
        count++;
        diff.data.set([255,0,0,255],4*i);
    }
    if(!count) return [0,null];
    ctx.putImageData(diff,0,0);
    return [100*count/a.length,canvas.toDataURL().split(',')[1]];
}"""


def compare(browser, left, right):
    def lines(folder):
        rows = json.loads((folder / "nav.json").read_text(encoding="utf8"))
        return [json.dumps(row, ensure_ascii=False, sort_keys=True) for row in rows]

    changes = list(difflib.unified_diff(lines(left), lines(right), left.name, right.name, lineterm=""))
    print("\n".join(changes) or "nav.json OK")
    dest = right / ("diff-from-" + left.name)
    dest.mkdir(exist_ok=True)
    page = browser.new_page()
    files = {p.name for d in (left, right) for p in (d / "shots").glob("*.png")}
    failed = 0
    for name in sorted(files):
        paths = [d / "shots" / name for d in (left, right)]
        output = dest / name
        output.unlink(missing_ok=True)
        if not all(p.exists() for p in paths):
            print(name, "missing", next(str(p) for p in paths if not p.exists()))
            failed += 1
            continue
        ratio, png = page.evaluate(PIXELS, [base64.b64encode(p.read_bytes()).decode() for p in paths])
        if png:
            failed += 1
            print(name, f"{ratio:.6f}%")
            output.write_bytes(base64.b64decode(png))
    print(f"{failed}/{len(files)} shots differ")
    return int(bool(changes or failed or not files))


def main():
    start = time.monotonic()
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(required=True, dest="command")
    commands.add_parser("run").add_argument("names", nargs=1)
    commands.add_parser("compare").add_argument("names", nargs=2)
    args = parser.parse_args()
    if not all(re.fullmatch(r"[\w-][\w.-]*", n) for n in args.names):
        parser.error("invalid snapshot name")
    folders = [OUT / n for n in args.names]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", args=[
            "--disable-gpu", "--disable-lcd-text", "--disable-partial-raster",
            "--num-raster-threads=1", "--disable-skia-runtime-opts",
        ])
        try:
            if args.command == "compare":
                return compare(browser, *folders)
            with Server(("127.0.0.1", 0), Handler) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                try:
                    run(browser, folders[0], f"http://127.0.0.1:{server.server_port}/")
                finally:
                    server.shutdown()
        finally:
            browser.close()
            print(f"{time.monotonic()-start:.1f}s")


if __name__ == "__main__":
    raise SystemExit(main())
