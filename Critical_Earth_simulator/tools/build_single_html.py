# -*- coding: utf-8 -*-
"""
단일 HTML 빌더 - 조감 모드 + 1인칭 탐험 모드를 파일 하나로 묶는다.
========================================================================
결과물: dist/MiniEarth.html  (더블클릭하면 브라우저에서 바로 열림, 서버·인터넷 불필요)

왜 iframe인가
  두 모드는 js/earth-model.js 를 각각 읽는다. 한 문서에 같이 넣으면 `const CO2_MIN`
  이 두 번 선언돼 SyntaxError가 난다. CSS도 style.css(조감)와 firstperson/style.css가
  같은 클래스명을 다르게 정의한다. iframe(srcdoc)에 넣으면 전역 스코프와 CSS가 문서
  단위로 갈라지므로, 두 모드의 소스를 한 줄도 고치지 않고 그대로 쓸 수 있다.

왜 부모가 자산을 들고 있나
  three.min.js(654KB)와 텍스처(base64 4.6MB)는 두 모드가 똑같이 쓴다. 각 iframe의
  srcdoc에 통째로 박으면 파일에 같은 내용이 두 벌 들어가 5MB 넘게 커진다. 그래서
  부모 문서가 window.__A__ 에 한 벌만 들고 있고, iframe은 빈 껍데기로 띄운 뒤
  부모가 자식 document에 <script>를 꽂아 넣는 방식으로 부팅한다.
  (file:// 에서도 srcdoc iframe은 부모와 같은 출처라 parent 접근이 된다 - 실측 확인)

재빌드: python tools/build_single_html.py
"""

import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "MiniEarth.html"

MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


def read(rel):
    p = ROOT / rel
    if not p.exists():
        sys.exit("[실패] 파일이 없습니다: %s" % rel)
    return p.read_text(encoding="utf-8")


def js_str(s):
    """JS 문자열 리터럴로. </script> 가 HTML 파서를 끊지 않게 </ 를 전부 이스케이프."""
    return json.dumps(s, ensure_ascii=False).replace("</", "<\\/")


def data_uri(path):
    mime = MIME.get(path.suffix.lower())
    if not mime:
        sys.exit("[실패] 처리할 수 없는 자산 형식: %s" % path.name)
    return "data:%s;base64,%s" % (mime, base64.b64encode(path.read_bytes()).decode("ascii"))


def body_of(html):
    m = re.search(r"<body[^>]*>(.*)</body>", html, re.S | re.I)
    if not m:
        sys.exit("[실패] <body>를 찾지 못했습니다")
    # 스크립트 태그는 부모가 순서대로 주입하므로 마크업에서는 빼낸다
    return re.sub(r"<script\b[^>]*>.*?</script>", "", m.group(1), flags=re.S | re.I).strip()


def inline_styles_of(html):
    """<head>의 <style> 블록 내용을 이어 붙인다 (index.html은 모달 CSS를 거기 둔다)."""
    head = re.search(r"<head[^>]*>(.*?)</head>", html, re.S | re.I)
    if not head:
        return ""
    return "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", head.group(1), re.S | re.I))


# ── 0. 출처 등록부 검사 ──────────────────────────────────────────────
# 화면의 data-src 키가 js/sources.js 에 없거나 원본 버전 표기가 어긋나면 빌드하지 않는다.
# (node가 없는 PC에서는 건너뛰고 알린다 - 단일 HTML은 node 없이도 만들 수 있어야 한다)
import shutil, subprocess
_node = shutil.which("node")
if _node:
    _r = subprocess.run([_node, str(ROOT / "tools" / "check_sources.js")], capture_output=True, text=True, encoding="utf-8")
    if _r.returncode != 0:
        sys.exit("[실패] 출처 등록부 검사(tools/check_sources.js)\n" + _r.stdout + _r.stderr)
else:
    print("[주의] node가 없어 출처 등록부 검사(tools/check_sources.js)를 건너뜁니다")

# ── 1. 공유 라이브러리 ────────────────────────────────────────────────
vendor = ROOT / "vendor"
if not (vendor / "three.min.js").exists() or not (vendor / "chart.umd.min.js").exists():
    sys.exit(
        "[실패] vendor/ 에 라이브러리가 없습니다. 아래 두 줄을 먼저 실행하세요.\n"
        "  curl -L -o vendor/three.min.js https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js\n"
        "  curl -L -o vendor/chart.umd.min.js https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js")

LIB = {
    "three": (vendor / "three.min.js").read_text(encoding="utf-8"),
    "chart": (vendor / "chart.umd.min.js").read_text(encoding="utf-8"),
}

# ── 2. 텍스처 → data URI ─────────────────────────────────────────────
TEX = {}
# 시작 화면 카드 그림(아래 4절 CARD_BG)은 껍데기만 쓰므로 앱 텍스처 묶음에 다시 넣지 않는다(같은 그림이 두 벌 들어가지 않게)
CARD_BG_FILES = {"current": "start_current.jpg", "future": "start_future.jpg", "fp": "start_fp.jpg"}
for p in sorted((ROOT / "texture_image").iterdir()):
    if p.name in CARD_BG_FILES.values():
        continue
    if p.is_file() and p.suffix.lower() in MIME:
        TEX["texture_image/" + p.name] = data_uri(p)

# ── 3. 두 모드의 CSS / 마크업 / 스크립트 ──────────────────────────────
aerial_html = read("index.html")
fp_html = read("firstperson/index.html")

# index.html 의 <link rel=stylesheet> 순서와 같아야 한다(토큰 → 기존 → 종이 테마 배치). 어긋나면 멈춘다.
AERIAL_CSS = ["css/theme.css", "style.css", "css/paper.css"]
_links = [h.split("?")[0].lstrip("/") for h in re.findall(r'<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"', aerial_html)]
if _links != AERIAL_CSS:
    sys.exit("[실패] index.html 의 스타일시트 순서가 빌더 목록과 다릅니다.\n  HTML : %s\n  빌더 : %s" % (_links, AERIAL_CSS))

# 4차 D1: 1인칭도 조감과 같은 토큰(css/theme.css)을 먼저 읽는다(마스터 §6-1). 예전에는 firstperson/style.css 만 합쳐서
# 토큰을 붙이면 단일 HTML 의 1인칭만 var(--…) 가 비어 글자·패널 색이 사라졌을 것이다. 순서가 어긋나면 멈춘다.
FP_CSS = ["css/theme.css", "firstperson/style.css"]
_fp_links = [h.split("?")[0].lstrip("/") for h in re.findall(r'<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"', fp_html)]
_fp_links = [h if "/" in h else "firstperson/" + h for h in _fp_links]
if _fp_links != FP_CSS:
    sys.exit("[실패] firstperson/index.html 의 스타일시트 순서가 빌더 목록과 다릅니다.\n  HTML : %s\n  빌더 : %s" % (_fp_links, FP_CSS))

CSS = {
    "aerial": "\n".join(read(f) for f in AERIAL_CSS) + "\n" + inline_styles_of(aerial_html),
    "fp": "\n".join(read(f) for f in FP_CSS) + "\n" + inline_styles_of(fp_html),
}
BODY = {"aerial": body_of(aerial_html), "fp": body_of(fp_html)}

AERIAL_JS = ["js/earth-model.js", "js/earth-data.js", "js/sources.js", "js/theme.js", "js/icons.js",
             "js/source-tip.js", "js/earth-system.js", "js/earth-visual.js", "js/common.js", "js/ir-scope.js", "js/data-catalog.js", "js/graph-workspace.js", "js/worksheet-store.js", "js/worksheet.js", "js/tab-current.js",
             "js/tab-future.js", "js/inquiry-steps.js", "js/inquiry.js", "js/xlsx-lite.js", "js/main.js"]
# 4차 A3: 직접 실험 스크립트 5개(live-fit·tab-live·live-analysis·live-setup·live-file)를 뺐다.
# xlsx-lite.js 는 남긴다 — downloadBlob 을 tab-future.js·inquiry.js·worksheet.js 가 쓴다(마스터 §6-2).
# 4차 B2: fp-weather.js·fp-audio.js 를 뺐다(날씨·환경음 삭제, 마스터 D4).
# 4차 C1: earth-visual(조감과 같은 시각 언어 식)·fp-model(1인칭 값 계산)을 fp-world 앞에 넣었다.
# 4차 D1: 조감과 같은 공용 부품 넷(sources·theme·icons·source-tip)을 earth-data 뒤, earth-system 앞에 넣었다.
# 4차 D3: 학습지 공용 저장소(worksheet-store)를 공용 부품 뒤에, 학습지 패널(fp-sheet)을 fp-field 뒤에 넣었다.
# 4차 D4: 첫 진입 안내(fp-onboard)를 fp-sheet 뒤에 넣었다.
# 4차 E1: 타임라인 막대(fp-timeline)를 fp-onboard 뒤에 넣었다.
# 4차 F2: 행동 카드·행동 지점(fp-actions)을 fp-timeline 뒤에 넣었다.
# 4차 M2: 카페 미니게임(fp-stage-cafe)을 fp-stage 뒤에 넣었다.
# 4차 G1: 1인칭 학습지 내보내기 — 엑셀 쓰기(xlsx-lite, 조감과 같은 파일)를 worksheet-store 뒤에, fp-export 를 fp-society 뒤에 넣었다.
# 4차 M1: 미니게임 무대 — 소품 도구(fp-stage-kit)·무대 관리자(fp-stage)를 fp-player 뒤, fp-main 앞에 넣었다.
FP_JS = ["js/earth-model.js", "js/earth-data.js", "js/sources.js", "js/theme.js", "js/icons.js",
         "js/source-tip.js", "js/worksheet-store.js", "js/xlsx-lite.js", "js/earth-system.js", "js/earth-visual.js",
         "js/society-core.js", "js/actions-core.js", "firstperson/fp-model.js", "firstperson/fp-world.js", "firstperson/fp-tech-world.js",
         "firstperson/fp-minimap.js", "firstperson/fp-field.js", "firstperson/fp-sheet.js", "firstperson/fp-onboard.js", "firstperson/fp-timeline.js",
         "firstperson/fp-actions.js", "firstperson/fp-society.js", "firstperson/fp-mission.js", "firstperson/fp-export.js", "firstperson/fp-tools.js", "firstperson/fp-player.js",
         "firstperson/fp-stage-kit.js", "firstperson/fp-stage.js", "firstperson/fp-stage-cafe.js",
         "firstperson/fp-recycle-items.js", "firstperson/fp-stage-recycle.js", "firstperson/fp-stage-council.js",
         "firstperson/fp-main.js"]


# index.html 쪽에 스크립트가 추가됐는데 이 목록을 안 고치면 조용히 깨진 파일이 나온다.
# 빌드할 때마다 HTML의 실제 <script src> 순서와 대조해서, 어긋나면 즉시 멈춘다.
def script_srcs(html):
    # three.js·Chart.js는 빌더가 vendor/ 에서 직접 넣으므로 목록 대조에서 뺀다 (CDN 주소든 vendor/ 주소든)
    return [s for s in re.findall(r'<script[^>]+src="([^"]+)"', html)
            if "cdn.jsdelivr.net" not in s and not s.lstrip("/").startswith("vendor/")]


def norm_src(s, prefix):
    s = s.split("?")[0].lstrip("/")
    return s if "/" in s else prefix + s


for label, html, expected, prefix in (
        ("index.html", aerial_html, AERIAL_JS, ""),
        ("firstperson/index.html", fp_html, FP_JS, "firstperson/")):
    actual = [norm_src(s, prefix) for s in script_srcs(html)]
    if actual != expected:
        sys.exit("[실패] %s 의 스크립트 순서가 빌더 목록과 다릅니다.\n"
                 "  HTML : %s\n  빌더 : %s\n"
                 "  tools/build_single_html.py 의 목록을 맞춰 주세요." % (label, actual, expected))

JS = {"aerial": [read(f) for f in AERIAL_JS], "fp": [read(f) for f in FP_JS]}

# ── 4. 시작 화면(껍데기) ─────────────────────────────────────────────
# 시작 화면은 select.html 과 같은 종이(라이트) 테마다. 토큰은 css/theme.css 를 그대로 앞에 붙여 쓴다.
SHELL_CSS = read("css/theme.css") + """
* { box-sizing: border-box; }
html, body { margin:0; height:100%; }
body { background: var(--paper); color: var(--ink); }
#home { min-height:100vh; display:flex; flex-direction:column; align-items:center;
  justify-content:center; padding: var(--sp-5) var(--sp-4); }
.header { text-align:center; margin-bottom: var(--sp-5); }
.header h1 { font-family: var(--font-title); font-size: var(--fs-6); font-weight:700; margin:0 0 var(--sp-2); }
.header p { font-size: var(--fs-3); color: var(--ink-2); margin:0; line-height:1.6; }
/* 4차 A5: 카드 3장 한 줄 (select.html 과 같은 격자) */
.grid { display:grid; grid-template-columns:repeat(3, minmax(220px,300px)); gap: var(--sp-4);
  width:100%; max-width:932px; justify-content:center; }
@media (max-width:760px){ .grid { grid-template-columns:minmax(0,340px); } }
/* 모드 카드 = 이동(nav) 영역 버튼 (.btn 규칙은 css/theme.css) */
.card.btn { flex-direction:column; align-items:flex-start; justify-content:flex-start; gap: var(--sp-1);
  padding: var(--sp-4); white-space:normal; text-align:left; background: var(--paper-2); font-weight:400; }
.card.btn:hover { background: color-mix(in srgb, var(--ctl-nav) 10%, var(--paper-2)); }
.card .icon { display:inline-flex; color: var(--ctl-nav); }
.card .icon svg { width:30px; height:30px; }
.card .title { font-size: var(--fs-4); font-weight:700; color: var(--ink); }
.card .desc { font-size: var(--fs-2); color: var(--ink-2); line-height:1.55; }
/* 껍데기에는 3D가 없어 카드마다 그 모드의 정지 그림을 배경으로 깐다(그림이 있을 때만 .has-bg).
   글자가 그림 위에서도 읽히게 위쪽은 종이색을 짙게, 아래로 갈수록 그림이 보이게 덮는다 */
.card.btn.has-bg { background: linear-gradient(to bottom, color-mix(in srgb, var(--paper-2) 94%, transparent) 0%,
  color-mix(in srgb, var(--paper-2) 86%, transparent) 60%, color-mix(in srgb, var(--paper-2) 55%, transparent) 100%),
  var(--card-bg) center / cover no-repeat; min-height: 200px; }
.card.btn.has-bg:hover { background: linear-gradient(to bottom, color-mix(in srgb, var(--paper-2) 90%, transparent) 0%,
  color-mix(in srgb, var(--paper-2) 80%, transparent) 60%, color-mix(in srgb, var(--paper-2) 45%, transparent) 100%),
  var(--card-bg) center / cover no-repeat; }
.footer-hint { margin-top: var(--sp-5); font-size: var(--fs-1); color: var(--ink-2); text-align:center; line-height:1.7; }
#viewer { display:none; position:fixed; inset:0; background: var(--paper); }
#viewer.on { display:block; }
#frame { width:100%; height:100%; border:0; display:block; }
/* 1인칭 화면은 좌하단에 미니맵, 하단 중앙에 도구 단축바가 있다. 우하단만 비어 있다. */
#back { display:none; position:fixed; right:12px; bottom:12px; z-index:50; }
#back.on { display:inline-flex; }
#loading { position:fixed; inset:0; display:none; align-items:center; justify-content:center;
  color: var(--ink-2); font-size: var(--fs-2); z-index:40; }
#loading.on { display:flex; }
"""

CARDS = [
    ("current", "lines", "현재 실태",
     "관측 자료로 본 지구의 지금 — 대기 CO₂·기온·바다 pH·화석연료 배출 (NOAA·HadCRUT5·HOT·GCP)", ""),
    ("future", "globe", "미래 예측",
     "1750~2200년 · 사람이 내보낸 탄소가 지구를 어떻게 바꾸는지 재생하고, IPCC 시나리오와 직접 설계로 미래를 예측", ""),
    ("fp", "compass", "1인칭 탐험",
     "1인칭 시점으로 걸어다니며 환경을 조사하는 탐험 모드", ""),
]
# 문구는 select.html 카드와 같게 둔다(서버판과 파일판 시작 화면이 같은 말을 하게).

# 카드 배경 그림: 사람이 1440×900에서 찍어 texture_image/ 에 넣는다(각 200 KB 이하).
# 없으면 지금처럼 단색 카드로 두고 빌드는 멈추지 않는다 — 경고만.
CARD_BG_MAX = 200 * 1024
CARD_BG = {}
for _k, _name in CARD_BG_FILES.items():
    _p = ROOT / "texture_image" / _name
    if not _p.exists():
        print("[주의] 시작 화면 카드 그림이 없어 단색으로 둡니다: texture_image/%s" % _name)
        continue
    if _p.stat().st_size > CARD_BG_MAX:
        print("[주의] 시작 화면 카드 그림이 200 KB를 넘습니다(%d KB): texture_image/%s" % (_p.stat().st_size // 1024, _name))
    CARD_BG[_k] = data_uri(_p)

# 아이콘은 js/icons.js 를 껍데기에도 넣고 Icons.fill()로 채운다(이모지는 OS마다 모양이 달라 쓰지 않는다)
cards_html = "\n".join(
    '    <button class="card btn btn--nav{cls}" data-go="{key}"{dis}{bg}>'
    '<span class="icon" data-icon="{icon}" data-icon-size="30"></span><span class="title">{title}</span>'
    '<span class="desc">{desc}</span></button>'.format(
        key=k, icon=i, title=t, desc=d, dis=" disabled" if off else "",
        cls=" has-bg" if k in CARD_BG else "",
        bg=' style="--card-bg: url(%s)"' % CARD_BG[k] if k in CARD_BG else "")
    for k, i, t, d, off in CARDS)
ICONS_JS = read("js/icons.js")

# ── 5. 껍데기 로직 + 자식 문서 부팅 ──────────────────────────────────
BOOT_JS = r"""
window.__home__ = function () {
  document.getElementById('viewer').classList.remove('on');
  document.getElementById('back').classList.remove('on');
  document.getElementById('frame').srcdoc = '';
  try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
};

// 부모가 자식 window 안에서 코드 한 덩이를 실행시킨다.
// (자식 document에 <script>를 꽂으면 자식 전역 스코프에서 돈다 = 모드별 스코프 분리)
function runIn(w, code) {
  var s = w.document.createElement('script');
  s.textContent = code;
  w.document.head.appendChild(s);
}

// file:// 의 불투명 출처에서 localStorage 접근이 막히는 브라우저가 있다.
// 막히면 main.js / fp-main.js 가 최상위에서 바로 죽으므로 메모리 저장소로 대체한다.
var SHIM_STORAGE =
  "try { window.localStorage.setItem('__t','1'); window.localStorage.removeItem('__t'); }" +
  "catch (e) { var S = {}; Object.defineProperty(window, 'localStorage', { configurable: true, value: {" +
  "  getItem: function (k) { return Object.prototype.hasOwnProperty.call(S, k) ? S[k] : null; }," +
  "  setItem: function (k, v) { S[k] = String(v); }," +
  "  removeItem: function (k) { delete S[k]; }, clear: function () { S = {}; } } }); }";

// 텍스처는 부모가 data URI로 한 벌만 들고 있다. 앱 소스는 'texture_image/x.jpg' 또는
// '/texture_image/x.jpg' 로 부르므로, 로더 진입점에서 경로를 바꿔치기한다.
var SHIM_TEX =
  "(function () { var M = parent.__A__.tex;" +
  " function norm(u) { return String(u).split('?')[0].replace(/^\\.?\\//, ''); }" +
  " var P = THREE.TextureLoader.prototype, orig = P.load;" +
  " P.load = function (url, a, b, c) { return orig.call(this, M[norm(url)] || url, a, b, c); }; })();";

window.__boot__ = function (w, mode, tab) {
  var A = window.__A__, d = w.document;
  d.title = (mode === 'fp') ? '미니 지구 · 1인칭 탐험' : '미니 지구 모델';

  var st = d.createElement('style');
  st.textContent = A.css[mode];
  d.head.appendChild(st);

  // 앱 스크립트들이 최상위에서 getElementById 를 부르므로 마크업이 먼저 있어야 한다
  d.body.innerHTML = A.body[mode];

  // 1인칭 시작 값(배출 경로·연도). srcdoc 문서에는 주소 쿼리가 없어서 전역으로 넘긴다 (firstperson/fp-main.js FPScenario)
  if (mode === 'fp') w.__FP_QUERY__ = tab || '';
  // 4차 T4: 조감도 'future?preset=custom&levers=…' 처럼 쿼리를 받으면 앞은 탭, 뒤는 주소 쿼리 대신(js/tab-future.js 가 읽는다)
  if (mode === 'aerial' && tab && tab.indexOf('?') >= 0) { w.__AERIAL_QUERY__ = tab.slice(tab.indexOf('?')); tab = tab.slice(0, tab.indexOf('?')); }
  runIn(w, SHIM_STORAGE);
  runIn(w, A.lib.three);
  if (mode === 'aerial') runIn(w, A.lib.chart);
  runIn(w, SHIM_TEX);
  for (var i = 0; i < A.js[mode].length; i++) runIn(w, A.js[mode][i]);

  if (mode === 'aerial') {
    // "처음으로"는 머리줄(#topbar)과 예전 제목 칸 두 곳에 있다
    d.querySelectorAll('.home-link').forEach(function (home) {
      home.removeAttribute('href');
      home.style.cursor = 'pointer';
      home.addEventListener('click', function (e) { e.preventDefault(); parent.__home__(); });
    });
    // 머리줄 탭 버튼: 서버에서는 /dashboard?tab=… 로 이동하지만, 파일 하나에서는 같은 문서 안에서 바꾼다
    d.querySelectorAll('[data-tab-go]').forEach(function (a) {
      var go = a.getAttribute('data-tab-go');
      a.removeAttribute('href');
      a.style.cursor = 'pointer';
      a.addEventListener('click', function (e) { e.preventDefault(); w.switchTab(go); });
    });
    if (tab && typeof w.switchTab === 'function') w.switchTab(tab);
    // [1인칭으로] (3차 E4): 서버에서는 /firstperson/?scenario=…&year=… 로 가지만, 파일 하나에서는 껍데기가 1인칭을 열고 그 값을 넘긴다
    var fpGo = d.getElementById('fpGo');
    if (fpGo) {
      fpGo.removeAttribute('href');
      fpGo.style.cursor = 'pointer';
      fpGo.addEventListener('click', function (e) { e.preventDefault(); open_('fp', w.firstPersonQuery()); });
    }

  } else {
    // 1인칭에는 "처음으로" 링크가 없다. 포인터락이 풀려 있을 때만 껍데기 버튼을 보여 준다.
    document.getElementById('back').classList.add('on');
    // 4차 T4: 학습지 [우리 사회]의 [조감에서 그래프로 보기] — 서버에서는 /dashboard?tab=future&preset=custom&levers=… 로 가고,
    //   파일 하나에서는 껍데기가 조감을 열며 같은 값을 넘긴다(링크는 학습지가 다시 그리므로 문서에서 받는다)
    d.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-aerial-go]');
      if (!a) return;
      e.preventDefault();
      open_('aerial', a.getAttribute('data-aerial-go'));
    });
    w.document.addEventListener('pointerlockchange', function () {
      var locked = !!w.document.pointerLockElement;
      document.getElementById('back').classList.toggle('on', !locked);
    });
  }
  document.getElementById('loading').classList.remove('on');
};

function open_(mode, tab) {
  document.getElementById('loading').classList.add('on');
  document.getElementById('viewer').classList.add('on');
  if (mode === 'aerial') document.getElementById('back').classList.remove('on');
  document.getElementById('frame').srcdoc =
    '<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' +
    '<scr' + 'ipt>parent.__boot__(window,' + JSON.stringify(mode) + ',' +
    JSON.stringify(tab || null) + ')</scr' + 'ipt></body></html>';
}

document.querySelectorAll('.card[data-go]').forEach(function (el) {
  el.addEventListener('click', function () {
    var g = el.getAttribute('data-go');
    if (g === 'fp') open_('fp', null); else open_('aerial', g);
  });
});
document.getElementById('back').addEventListener('click', window.__home__);
"""

# ── 6. 조립 ──────────────────────────────────────────────────────────
assets = (
    "window.__A__={\n"
    "lib:{three:%s,chart:%s},\n"
    "css:{aerial:%s,fp:%s},\n"
    "body:{aerial:%s,fp:%s},\n"
    "js:{aerial:[%s],fp:[%s]},\n"
    "tex:{%s}\n};\n"
) % (
    js_str(LIB["three"]), js_str(LIB["chart"]),
    js_str(CSS["aerial"]), js_str(CSS["fp"]),
    js_str(BODY["aerial"]), js_str(BODY["fp"]),
    ",".join(js_str(s) for s in JS["aerial"]),
    ",".join(js_str(s) for s in JS["fp"]),
    ",".join("%s:%s" % (json.dumps(k), json.dumps(v)) for k, v in TEX.items()),
)

page = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>미니 지구 모델 시뮬레이션</title>
<style>%s</style>
</head>
<body class="paper">
<div id="home">
  <div class="header">
    <h1>미니 지구 모델 시뮬레이션</h1>
    <p>보고 싶은 화면을 골라 들어가세요. 설치도 인터넷 연결도 필요 없습니다.</p>
  </div>
  <div class="grid">
%s
  </div>
  <div class="footer-hint">이 파일 하나에 전부 들어 있습니다 — 더블클릭하면 바로 열립니다.</div>
</div>
<div id="viewer"><iframe id="frame" allow="pointer-lock; fullscreen; autoplay"></iframe></div>
<div id="loading">불러오는 중…</div>
<button id="back" class="btn btn--nav">← 처음으로</button>
<script>
%s
%s
%s
Icons.fill();
</script>
</body>
</html>
""" % (SHELL_CSS, cards_html, ICONS_JS, assets, BOOT_JS)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(page, encoding="utf-8")

print("빌드 완료: %s" % OUT.relative_to(ROOT).as_posix())
print("  크기          %.2f MB" % (OUT.stat().st_size / 1048576))
print("  텍스처        %d개" % len(TEX))
print("  스크립트      조감 %d개 / 1인칭 %d개" % (len(JS["aerial"]), len(JS["fp"])))
