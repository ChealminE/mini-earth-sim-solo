// ============================================================================
// 1인칭 미션 칸 (4차 보완 1) — 화면 오른쪽 위에 늘 떠 있는 '지금 미션'
// ----------------------------------------------------------------------------
// 왜: 과제는 학습지 [과제] 탭에만 있어서, 학습지를 닫고 걷는 동안 학생이 '지금 무엇을 하던 중이었나'를 잊었다(4차 이후 피드백).
//   게임의 미션 칸처럼 지금 할 일 하나를 크게, 다음 둘을 흐리게 늘 보이게 해 과제를 따라가게 한다.
// 자리: 오른쪽 위. 예전 기록 배지(#fieldBadge — '기록 N · 과제 k/15')를 이 칸의 머리로 옮겨 품었다(id 그대로 —
//   FPField.updateBadge·flash 가 그 요소를 그대로 고친다). 학습지가 열리거나(body.sheet-open) 무대 안(body.in-stage)이면 숨긴다(CSS).
// 숫자는 만들지 않는다: 과제·진행도는 모두 FPSociety.missionItems(탐험 지도와 같은 목록)에서, 과제 k/5 는 FPField.taskTally 에서.
//   할 일 문구도 과제 정의의 goal 글을 그대로 쓴다(missionItems 가 todo 로 넘긴다).
// 갱신: FPField.updateBadge 가 끝에서 FPMission.update() 를 부른다 — 기록·글·행동(FPActions.onChange)·미니게임·회의실 뒤와
//   탐험 지도 다시 그리기(FPSociety.renderMap → updateBadge)가 모두 그 함수를 거치므로 배지·지도·미션 칸이 같은 때 바뀐다.
// 4차 보완 4: 과제가 다섯(① 지금 재기 → ② 2100년 재기 → ③ 카페 → ④ 분리배출장 → ⑤ 미래 정책)으로 줄고 장이 없어져,
//   지금 미션 = 순서대로 덜 끝난 첫 과제, 다음 미션 = 그 뒤의 덜 끝난 둘이다. 예전의 장 고정(fp.ui.missionChapter)·[자동]은 뺐다.
// J(e.code 'KeyJ', 한글 ㅓ): 칸 접기/펴기(fp.ui.missionCollapsed). 키는 fp-player.js 가 받아 toggle() 을 부른다(글 칸 무시 규칙 그대로).
// 로드 순서: … fp-society → fp-mission → fp-export …(firstperson/index.html 과 빌더 FP_JS 를 같이 맞춘다).
//   읽는 순간에는 DOM 을 건드리지 않는다 — node 검사(tools/test_fp_model.js)가 pickMission 을 vm 으로 돌린다. init() 은 fp-main 이 부른다.
// ============================================================================
const FPMission = (() => {
  // ── 순수 계산(node 검사) ──────────────────────────────────────────────────
  // items = [{ key, title, done, ... }] (missionItems 순서 = 권하는 순서)
  // → { cur(지금 미션 = 덜 끝난 첫 과제 | null), next(그 뒤 덜 끝난 과제 ≤ 2), done(끝난 수), total, allDone }
  function pickMission(items) {
    const list = Array.isArray(items) ? items : [];
    const left = list.filter(x => !x.done);
    return { cur: left[0] || null, next: left.slice(1, 3), done: list.length - left.length, total: list.length, allDone: !left.length };
  }
  // 진행 표시: 횟수를 세는 조건(goal 이 있는 것)은 '라벨 n/goal회', 글·체험 조건은 '라벨'(채우면 ✓).
  //   ⑥ '행동 3개 이상 고름'은 횟수가 아니라 개수라 '회'를 붙이지 않는다
  const subText = s => (s.goal ? `${s.label} ${Math.min(s.n, s.goal)}/${s.goal}${/고름$/.test(s.label) ? '' : '회'}` : s.label);

  // ── 화면 ──────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DONE_MS = 1800;   // '미션 완료!' 강조 시간 — 걷다가 곁눈으로 볼 만큼, 다음 미션을 가리지 않을 만큼
  let el = null, lastKey = null, lastTitle = '', pending = null, doneT = 0, pick = null, collapsed = false, items = [];
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hiddenNow = () => document.body.classList.contains('sheet-open') || document.body.classList.contains('in-stage');
  function readUi() { try { return WorksheetStore.readFp().ui || {}; } catch (e) { return {}; } }
  function writeUi(fn) { try { WorksheetStore.updateFp(fp => fn(fp.ui)); } catch (e) { /* 저장이 막히면 이번 화면 동안만 */ } }

  // 탐험 지도와 같은 목록(FPSociety.missionItems)
  function gather() {
    if (typeof FPSociety === 'undefined' || !FPSociety.missionItems) return [];
    let fp = {};
    try { fp = WorksheetStore.readFp(); } catch (e) { fp = {}; }
    return FPSociety.missionItems(fp, typeof FPField !== 'undefined' ? FPField.rows : []);
  }

  function update() {
    if (!el) return;
    items = gather();
    pick = pickMission(items);
    // 지금 미션이 끝났는지: 바로 전에 보이던 미션이 이번 목록에서 완료면 '미션 완료!' (처음 그릴 때는 알리지 않는다)
    if (lastKey) {
      const was = items.find(x => x.key === lastKey);
      if (was && was.done) celebrate(lastTitle);
    }
    lastKey = pick.cur ? pick.cur.key : null;
    lastTitle = pick.cur ? pick.cur.title : '';
    // 머리: 전체 진행 막대·퍼센트(탐험 지도와 같은 FPSociety.fracOf)
    const f = FPSociety.fracOf ? FPSociety.fracOf(items) : 0, pct = Math.round(f * 100);
    $('msBar').style.width = `${pct}%`;
    $('msBar').parentElement.setAttribute('aria-label', `전체 진행 ${pct} %`);
    $('msPct').textContent = `${pct} %`;
    // 지금 미션
    const cur = pick.cur;
    $('msCur').hidden = !cur;
    $('msEmpty').hidden = !!cur;
    if (cur) {
      $('msTitle').textContent = cur.title;
      $('msTodo').textContent = cur.todo;
      $('msCurBar').style.width = `${Math.round(cur.frac * 100)}%`;
      $('msCurBar').parentElement.setAttribute('aria-label', `진행 ${Math.round(cur.frac * 100)} %`);
      $('msSubs').innerHTML = (cur.subs || []).map(s => `<span class="ms-sub${s.ok ? ' ok' : ''}">${s.ok ? '✓ ' : ''}${esc(subText(s))}</span>`).join('');
      $('msPlace').hidden = !cur.place;
      $('msSheet').hidden = !cur.sel;
    } else {
      $('msEmpty').textContent = '다섯 과제를 모두 마쳤어요 — 학습지 [기록] 탭에서 엑셀로 내보내세요.';
    }
    $('msNext').innerHTML = pick.next.map(x => `<li>${esc(x.title)}</li>`).join('');
    $('msNextWrap').hidden = !pick.next.length;
    if (pending && !hiddenNow()) celebrate(pending);
  }

  // '미션 완료!' — 학습지·무대 안에서 끝났으면(칸이 숨어 있으면) 칸이 다시 보일 때 띄운다
  function celebrate(title) {
    if (!el) return;
    if (hiddenNow()) { pending = title; return; }
    pending = null;
    const box = $('msDone');
    box.textContent = `미션 완료! ${title}`;
    box.hidden = false;
    el.classList.toggle('is-anim', !reduced());   // 움직임 줄이기면 효과 없이 글만
    el.classList.add('is-done');
    clearTimeout(doneT);
    doneT = setTimeout(() => { box.hidden = true; el.classList.remove('is-done', 'is-anim'); }, DONE_MS);
  }

  function setCollapsed(v, save = true) {
    collapsed = !!v;
    if (!el) return;
    el.classList.toggle('is-collapsed', collapsed);
    $('msBody').hidden = collapsed;
    const t = $('msToggle');
    t.setAttribute('aria-expanded', String(!collapsed));
    $('msToggleText').textContent = collapsed ? '펴기' : '접기';
    if (save) writeUi(ui => { ui.missionCollapsed = collapsed; });
  }
  const toggle = () => setCollapsed(!collapsed);

  // [학습지에서 보기]: [과제] 탭을 열고 그 과제 카드로 스크롤 + 잠깐 테두리
  function showInSheet() {
    const cur = pick && pick.cur;
    if (!cur || typeof FPSheet === 'undefined') return;
    FPSheet.open('tasks');
    requestAnimationFrame(() => {
      const card = document.querySelector(`#sheet ${cur.sel}`);
      if (!card) return;
      card.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
      card.classList.add('is-target');
      setTimeout(() => card.classList.remove('is-target'), 2400);
    });
  }
  // [위치 안내]: 미니맵에 그 장소 + 화살표(순간이동 없음 — 학습지 버튼과 같은 규칙). 지금이 현재가 아니면 들어갈 수 없다고 같이 알린다
  function guide() {
    const cur = pick && pick.cur;
    if (!cur || !cur.place || typeof FPMinimap === 'undefined') return;
    FPMinimap.setTarget(cur.place);
    const q = typeof FPStage !== 'undefined' && FPStage.places ? FPStage.places().find(p => p.stage === cur.place) : null;
    const name = q ? q.title : cur.title, nowY = FPModel.NOW_YEAR;
    const now = typeof FPScenario === 'undefined' || FPScenario.year === nowY;
    if (typeof FPField !== 'undefined') FPField.toast(now ? `미니맵에 ${name} 위치를 표시했어요 — 화살표를 따라가 보세요`
      : `미니맵에 ${name} 위치를 표시했어요 — 현재(${nowY})로 가야 해요`, 3600);
  }

  function init() {
    el = $('mission');
    if (!el) return;
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'msToggle') toggle();
      else if (b.id === 'msSheet') showInSheet();
      else if (b.id === 'msPlace') guide();
      // 누른 버튼에 초점이 남으면 다시 잠근 뒤 Space(점프)가 그 버튼을 또 누른다 — 학습지 닫기(FPSheet.close)와 같은 까닭
      if (el.contains(document.activeElement)) document.activeElement.blur();
    });
    // 학습지를 닫거나 무대에서 나와 칸이 다시 보일 때, 숨어 있는 동안 끝난 미션의 '미션 완료!'를 띄운다
    new MutationObserver(() => { if (pending && !hiddenNow()) celebrate(pending); })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setCollapsed(!!readUi().missionCollapsed, false);
    update();
  }

  return { pickMission, subText, init, update, toggle, get collapsed() { return collapsed; }, get current() { return pick; } };
})();
