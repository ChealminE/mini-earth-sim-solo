// ============================================================================
// 1인칭 모드 - 야장(野帳) & 횡단 조사
// ----------------------------------------------------------------------------
// 왜 필요한가:
//   측정이라는 행위는 만들어 놨는데 잰 값이 표시창에 잠깐 떴다가 사라졌다.
//   조감 모드에는 CSV/PNG 내보내기, 축 설정, 추세선, 그래프 병합까지 있는데
//   1인칭에서는 아무 결론도 못 내렸다. "구경하는 곳"에 머무르는 이유였다.
//
//   1인칭 모드가 조감 모드에 없는 걸 딱 하나 가지고 있다: 공간이다.
//   조감 모드는 전 지구 평균값 하나뿐이라 도시 열섬도, 나무 밑 CO2 저하도 보여줄 수 없다.
//   그 공간 변이를 숫자로 붙잡아 가져 나갈 수 있게 하는 것이 이 파일의 목적이다.
//
// 4차 G1: 측정 기록은 학습지 공용 저장소 fp.records 에 한 측정 = 한 줄로 쌓는다(새로 고쳐도 남는다, 최대 RECORD_MAX 줄).
// 내보내기(.xlsx 시트 7장 · .csv 측정 기록만)는 firstperson/fp-export.js(FPExport)가 맡는다 — 예전 19열 야장 CSV(시각·바람·게임 시간 등)는 지웠다.
//
// 4차 D3: 야장 패널(#fieldPanel)은 오른쪽 학습지 패널(firstperson/fp-sheet.js)의 [과제]·[기록] 탭으로 옮겼다.
// 이 파일은 내용(기록·통계·횡단 조사·과제 카드)만 그리고, 열고 닫기·탭은 FPSheet 가 맡는다.
// 현장 과제 답은 학습지 공용 저장소(js/worksheet-store.js)의 fp.tasks 에 둔다.
// ============================================================================

const FPField = {
  // {n, iso, year, branch, branchKo, path, society, scale, city, kind, kindKo, spot, spotKo, zone, seaClass, nearCoral, value, unit,
  //  x, z(세계 유닛), transect(m), co2, sw, waterTemp} — year·branch·path 는 4차 E3, society·scale·city·transect 는 G1
  rows: [],
  transect: null,    // 진행 중인 횡단 조사
  _doneTasks: new Set(),
};

const SPOT_KO = {
  // 4차 C2(마스터 D9): 지면 3종(해변 모래·녹지 지면·도시 지면)을 뺐다 — 땅을 겨눠도 그 구역 대기를 잰다
  sea: '해수', ice: '빙하',
  airOcean: '해양 대기', airGreen: '녹지 대기', airCity: '도심 대기',
};
const KIND_KO = { temp: '온도', ph: 'pH', co2: 'CO2', sea: '해수분석' };
// 기록 알림(토스트) 글: 항목 + 값 + 단위. 자릿수는 계측기 분해능(fp-tools TOOL_SPEC.res)과 같게
function recordText(r) {
  if (r.kind === 'co2') return `CO₂ ${r.value.toFixed(0)} ppm`;
  if (r.kind === 'temp') return `온도 ${r.value.toFixed(1)} °C`;
  if (r.kind === 'ph') return `pH ${r.value.toFixed(2)}` + (r.waterTemp != null ? ` (수온 ${r.waterTemp.toFixed(1)} °C)` : '');
  return `Ω ${r.value.toFixed(2)}` + (r.sw ? ` · 수온 ${r.sw.temp.toFixed(1)} °C` : '');
}
// 바다를 잰 기록은 냉수대·경계·개방 해역으로 나눠 적는다 (유빙과의 거리로 정하는 위치 구분)
const SEA_CLASS_KO = { cold: '냉수대', edge: '냉수대 경계', open: '개방 해역' };
const CORAL_NEAR = 0.06;   // 산호에서 이 거리(실척 3m) 안에서 잰 바다 기록은 '산호 곁'으로 본다
// 해수 분석기 채널 (야장 통계·CSV가 쓰는 이름과 소수 자리)
const SW_CH = [
  { key: 'co2aq', ko: '해수분석 용존CO₂(µmol/kg)', unit: 'µmol/kg', dec: 1 },
  { key: 'dic',   ko: '해수분석 DIC(µmol/kg)',     unit: 'µmol/kg', dec: 0 },
  { key: 'omega', ko: '해수분석 Ω',                unit: '',        dec: 2 },
  { key: 'temp',  ko: '해수분석 수온(°C)',          unit: '°C',      dec: 2 },
];

// ── 저장할 기록 한 줄 (4차 G1, 학습지 공용 저장소 fp.records) ──────────────────────
// fp.records[i] = { n, time, year, branch, society, scale, city, path, zone, spot, spotKo, seaClass, nearCoral,
//                   tool, value, unit, x, z(실척 m), transect(m | null), co2, channels(해수 분석기 네 값 | null), waterTemp }
// 한 측정 = 한 줄로 둔다. 해수 분석기의 네 값(용존CO₂·DIC·Ω·수온)은 channels 에 같이 넣고, 학습지 표·CSV 로 내보낼 때
// 채널마다 한 줄로 펼친다(FPExport.lines) — 저장을 채널 줄로 하면 과제 판정·미니맵이 쓰는 '한 측정' 묶음을 다시 맞춰야 해서.
// 2,000줄 상한: localStorage 약 5 MB 안에서 한 줄 약 0.3 KB → 0.6 MB. 넘으면 저장하지 않고 안내한다(자동 삭제 없음).
const RECORD_MAX = 2000;
const FIELD_BRANCH_KO = { past: '과거', now: '현재', base: '기준 미래', mine: '나의 미래' };   // fp-main BRANCH_KO 와 같은 이름(저장값에서 되살릴 때)
const recRound1 = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
// 기록 path → 사회의 선택 · 참여 규모 · 우리 도시(%). 기준 미래 = '선택', 나의 미래 = 'mine:선택:규모:행동', 우리 도시 참여 = 끝 ':cityNN'(fp-main recordTag)
//   과거·현재는 사회의 선택과 무관한 하나의 역사(D6)라 사회의 선택·참여 규모를 비운다(우리 도시만 현재에 있을 수 있다)
function pathParts(branch, path) {
  const p = String(path || ''), cm = /:city(\d+)$/.exec(p), parts = p.replace(/:city\d+$/, '').split(':');
  const city = cm ? Number(cm[1]) : 0;
  if (branch === 'mine') return { society: parts[1] || '', scale: parts[2] || '', city };
  if (branch === 'base') return { society: parts[0] || '', scale: '', city };
  return { society: '', scale: '', city };
}
// 메모리의 기록 줄(row) → 저장 줄. 순수(node 검사용). 값은 계측기에 뜬 값 그대로(이미 분해능으로 맞춰져 있다)
function toRecord(r) {
  return {
    n: r.n, time: r.iso, year: r.year, branch: r.branch, society: r.society || '', scale: r.scale || '', city: r.city || 0, path: r.path || '',
    zone: r.zone || '', spot: r.spot || '', spotKo: r.spotKo || '', seaClass: r.seaClass || null, nearCoral: !!r.nearCoral,
    tool: r.kind, value: r.value, unit: r.unit, x: recRound1(r.x * 50), z: recRound1(r.z * 50), transect: r.transect == null ? null : recRound1(r.transect),
    co2: recRound1(r.co2), channels: r.sw ? { ...r.sw } : null, waterTemp: r.waterTemp == null ? null : r.waterTemp,
  };
}
// 저장 줄 → 메모리의 기록 줄. 저장값이 낡거나 깨졌으면 null(그 줄은 버린다)
function fromRecord(d) {
  if (!d || typeof d !== 'object' || !KIND_KO[d.tool] || !Number.isFinite(d.value)) return null;
  return {
    n: d.n, iso: d.time || '', year: d.year, branch: d.branch, branchKo: FIELD_BRANCH_KO[d.branch] || '', path: d.path || '',
    society: d.society || '', scale: d.scale || '', city: d.city || 0,
    kind: d.tool, kindKo: KIND_KO[d.tool], spot: d.spot || '', spotKo: d.spotKo || '', zone: d.zone || '',
    seaClass: d.seaClass || null, nearCoral: !!d.nearCoral, value: d.value, unit: d.unit,
    x: (Number(d.x) || 0) / 50, z: (Number(d.z) || 0) / 50, transect: d.transect == null ? null : d.transect,
    co2: d.co2, sw: d.channels && typeof d.channels === 'object' ? { ...d.channels } : null, waterTemp: d.waterTemp == null ? null : d.waterTemp,
  };
}
FPField.RECORD_MAX = RECORD_MAX;
FPField.toRecord = toRecord;
FPField.fromRecord = fromRecord;
FPField.pathParts = pathParts;

// ── 기록 ────────────────────────────────────────────────────────────────────
// FPTools가 측정을 '확정'했을 때만 부른다(수렴 중인 값은 기록하지 않는다).
FPField.record = function (tool, value, reading) {
  // 해수 분석기는 한 번에 네 값(용존CO2·DIC·Ω·수온)을 낸다. 대표값은 Ω로 두고
  // 나머지는 sw에 함께 담는다. pH미터가 병기한 수온은 waterTemp에 둔다.
  const spec = { temp: '°C', ph: 'pH', co2: 'ppm', sea: 'Ω' }[tool.kind];
  const x = reading.at ? reading.at.x : FPPlayer.pos.x;
  const z = reading.at ? reading.at.z : FPPlayer.pos.z;
  // 바다를 잰 기록(온도계·pH미터·해수 분석기)은 어느 바다인지까지 적는다
  const isSea = reading.spot === 'sea' && tool.kind !== 'co2';
  const seaClass = isSea ? seaZoneClass(x, z) : null;
  // 4차 E3: 어느 해·어느 갈래·어느 경로에서 잰 값인지(fp-main FPScenario.recordTag). 측정 중에 연도가 바뀌면 E2 가 그 측정을 취소하므로
  // 확정 순간의 연도 = 겨눈 순간의 연도다
  const tag = typeof FPScenario !== 'undefined' && FPScenario.recordTag ? FPScenario.recordTag()
    : { year: FPModel.NOW_YEAR, branch: 'now', branchKo: '현재', path: FPModel.BASE_PRESET };
  // 4차 G1: 횡단 조사 중이면 '그 순간의' 시작점 거리를 기록에 남긴다(예전 CSV 는 내보낼 때의 횡단 조사로 다시 재서, 조사를 끝내면 빈칸이 됐다)
  const T = this.transect;
  const row = {
    n: this.rows.length + 1,
    year: tag.year, branch: tag.branch, branchKo: tag.branchKo, path: tag.path,
    ...pathParts(tag.branch, tag.path),   // 사회의 선택 · 참여 규모 · 우리 도시(%) — 학습지 표의 칸(G1)
    kind: tool.kind,
    kindKo: KIND_KO[tool.kind],
    spot: reading.spot || '',
    spotKo: isSea ? `해수(${SEA_CLASS_KO[seaClass]})` : (SPOT_KO[reading.spot] || (reading.zone || '')),
    zone: reading.zone || '',
    seaClass,
    nearCoral: isSea && nearestCoralDist(x, z) < CORAL_NEAR,
    value,
    unit: spec,
    x, z,
    transect: T ? Math.hypot(x - T.x0, z - T.z0) * 50 : null,
    co2: FPWorld.co2,                                       // 그해 전 지구 CO₂ — 미니맵 'CO₂ 평균 대비' 색점이 쓴다
    sw: reading.values ? { ...reading.values } : null,     // 해수 분석기 측정값 (용존CO2·DIC·Ω·수온)
    waterTemp: reading.waterTemp != null ? reading.waterTemp                 // pH미터 병기 수온
             : (reading.values ? reading.values.temp
             : (tool.kind === 'temp' && isSea ? value : null)),               // 온도계로 잰 해수
    // 4차 G1: 해수 pCO₂(학생이 재는 값이 아님)·바람('무풍' 고정, B3)·게임 시간(빈칸, C4)·시각(12 고정, D2) 칸은 뺐다
    iso: new Date().toISOString(),
  };
  this.rows.push(row);
  if (this.transect) this.addTransectPoint(row);
  // 4차 G1: 저장소에 한 줄. 상한(RECORD_MAX)이 차면 저장하지 않고 안내만 한다(자동 삭제 없음 — 3차 C4 증거 상한과 같은 방식)
  const saved = FieldStore.addRecord(toRecord(row));
  // 4차 D2: HUD 에서 측정값을 뺐으므로, 확정된 값은 이 짧은 알림으로 한 번 보여 준다(예: '도심 대기 CO₂ 449 ppm · 기록 #12').
  // 과제 완료 알림이 이걸 덮어써야 하므로 checkTasks 보다 먼저 띄운다.
  if (saved) this.toast(`${row.spotKo} ${recordText(row)} · 기록 #${row.n}`, 2600);
  else this.toast(`기록 #${row.n} — 저장할 수 있는 기록 ${RECORD_MAX.toLocaleString('ko-KR')}줄이 찼어요. [엑셀로 내보내기] 뒤 [기록 지우기]로 비우세요(이 뒤의 기록은 새로 고치면 사라져요).`, 6500);
  this.checkTasks();
  this.refresh();
  this.flash();
};

FPField.clear = function () {
  this.rows.length = 0;
  FieldStore.clearRecords();
  this.transect = null;
  this._doneTasks.clear();
  // 진행 중이던 측정이 나중에 확정돼서 '지운 뒤'에 한 줄 끼어드는 일을 막는다
  if (typeof FPTools !== 'undefined') FPTools.slots.forEach(t => { if (t) t.reading = null; });
  this.refresh();
};

// ── 과제 ① 지금 재기 (4차 보완 4 — 과제를 다섯으로 줄임) ─────────────────────────────
// 왜 줄였나: 과제가 15개(네 장)라 수업 시간 안에 끝나지 않고, 학생이 무엇부터 할지 몰랐다(4차 이후 피드백, 사람 결정 2026-12-09).
//   남긴 다섯 = ① 지금(2026) 재기 → ② 시나리오를 골라 2100년 재기 → ③ 카페 → ④ 분리배출장 → ⑤ 미래 정책(회의실). 권하는 순서도 이대로다.
//   ①②는 같은 것(도심 대기 CO₂ · 바다 pH 각 3번)을 지금과 미래에서 재는 짝이다(사람 결정 'CO₂·pH 3회씩', 미래 = 2100년).
//   번호는 이 파일(①~④ 제목)과 fp-society.js SOC_TASKS(⑤ 제목)에, 순서는 FPSociety.missionItems 한 곳에 있다.
// 뺀 과제(예전 ①② 바다 화학 · ③④⑤ 현장 관찰 · ⑥~⑨ 행동·나의 미래·우리 도시·사회의 선택 · ⑬⑭⑮)에 학생이 이미 쓴 글(fp.tasks)은
//   지우지 않는다 — 조감 [기록]·엑셀 '과제 답' 시트가 저장값을 그대로 보여 준다. 계측기·[나의 행동]·[우리 사회] 탭 기능은 그대로다.
// 판정은 '야장에 쌓인 기록 수'로만 한다. 모형 값이나 측정값이 맞는지는 보지 않는다 -
// 계측 노이즈 때문에 판정이 흔들리면 안 되고, 결론은 학생이 평균·표준편차로 내야 하기 때문이다.
// ① 은 현재(NOW_YEAR, '하나의 역사')에서 '우리 도시' 참여 없이 잰 기록만 센다 — 참여 중 기록(path 끝 ':cityNN')은
//   도심 CO₂가 낮아진 다른 세계라 ②와 견줄 '지금'이 아니다.
const MEASURE_GOAL = 3;
const isCity = r => /:city\d+$/.test(String(r.path || ''));
const isCityCO2 = r => r.kind === 'co2' && r.spot === 'airCity';
const isPH = r => r.kind === 'ph';
const INQUIRY = [
  {
    id: 'now', title: '① 지금의 공기와 바다 재기',
    concept: '현재(2026) · 도심 대기 CO₂ · 바다 pH',
    goal: '현재(2026)의 도심 대기 CO₂와 바다 pH를 각각 3번 재서 지금의 값을 기록한다.',
    how: '3번 CO₂센서를 들고 도심(건물 사이) 공기를, 2번 pH미터를 들고 바다를 겨눠 좌클릭하세요. 각각 3번 이상 재세요.',
    think: '한 번 잰 값과 세 번 잰 평균은 얼마나 다를까? 다음 과제 ②에서 2100년의 같은 자리와 견주어 보세요.',
    subs: [
      { label: '지금 도심 CO₂', goal: MEASURE_GOAL, test: r => r.year === FPModel.NOW_YEAR && isCityCO2(r) && !isCity(r) },
      { label: '지금 바다 pH', goal: MEASURE_GOAL, test: r => r.year === FPModel.NOW_YEAR && isPH(r) && !isCity(r) },
    ],
  },
];
// fp.tasks[id].scenario: 조감 [기록] 탭(worksheet.js renderFp)이 PRESET_KO[scenario] 로 이름을 찾는다 — SSP 세 경로는 그 키 그대로,
// 4차 F3 의 NDC·설계한 사회는 조감에 키가 없으므로 한국어 이름을 그대로 넣는다(조감은 못 찾으면 글을 그대로 보인다)
const scenarioTag = () => (/^ssp/.test(FPScenario.choice) ? FPScenario.choice : FPScenario.shortName());
// 공용 저장소의 fp 묶음 읽기·쓰기 (4차 D3: js/worksheet-store.js — try/catch·메모리 대체는 그쪽이 맡는다)
// fp.tasks[id] = { id, title, link, obs: {연도: 글}, diff, scenario, time } — 조감 [기록] 탭 renderFp 가 이 모양을 읽는다(마스터 §6-4)
const FieldStore = {
  read: () => WorksheetStore.readFp(),
  // 4차 G1: 측정 기록(fp.records). 저장소가 막혀도 WorksheetStore 가 메모리로 받아 준다 — 여기서는 예외만 삼킨다(마스터 §6-4)
  addRecord(rec) {
    let ok = true;
    try {
      WorksheetStore.updateFp(fp => {
        if (fp.records.length >= RECORD_MAX) { ok = false; return; }
        fp.records.push(rec);
      });
    } catch (e) { /* 이번 화면 동안만(FPField.rows) */ }
    return ok;
  },
  clearRecords() {
    try { WorksheetStore.updateFp(fp => { fp.records = []; }); } catch (e) { /* 메모리만 비운다 */ }
  },
  loadRecords() {
    try { return (this.read().records || []).map(fromRecord).filter(Boolean); } catch (e) { return []; }
  },
};
// ── 과제 ②③④ (4차 보완 4) — ② 시나리오를 골라 2100년 재기 · ③ 카페 · ④ 분리배출장 ─────────────
// 판정은 기록 수·글 유무·체험 여부로만(2차 이후 원칙) — 잰 값이 맞는지, 차이가 났는지는 보지 않는다.
// 저장 모양: fp.tasks[id] = { id, title, link, obs: {칸 이름: 글}, diff, scenario, time } — 조감 [기록] 탭(renderFp)이 그대로 보인다(함정 4).
// ②: 사회의 선택(시나리오)은 현재(2026)에서만 고른다([나의 행동] 맨 위 '③ 사회의 선택'). 그다음 2100년 기준 미래에서 ①과 같은 것
//   (도심 대기 CO₂ · 바다 pH)을 3번씩 잰다. 시나리오를 바꿔 가며 쟀으면 가장 많이 잰 시나리오 하나만 센다(서로 다른 미래를 섞지 않게 —
//   E3 summary 와 같은 규칙, 수가 같으면 나중에 처음 잰 시나리오). '나의 미래' 갈래·'우리 도시' 참여 중 기록은 세지 않는다
//   (시나리오만 다른 두 세계를 견주게). ①의 기록 평균과 견준 '평균 차이 vs 계측 오차'를 나란히 적는다(F §6-4 정직한 체감 — meanGap).
// ③④ 의 id 는 예전 ⑩⑪(act_cafe·act_recycle) 그대로 — 이미 쓴 글이 이어진다(저장된 제목은 syncTaskTitles 가 새 번호로).
const ACT_LINK = '나의 행동';
const FUTURE_YEAR = 2100;
// 기준 미래 path = '경로[:cityNN]'(fp-main recordTag) — 앞 조각이 사회의 선택(시나리오) id
const pathPart = (r, i) => String(r.path || '').split(':')[i] || '';
const ACT_TASKS = [
  { id: 'future_measure', no: '②', title: '② 시나리오를 골라 2100년 재기', concept: '사회의 선택(시나리오) · 2100년 기준 미래',
    goal: '현재(2026)에서 사회의 선택(시나리오)을 하나 고르고, 2100년으로 가서 ①과 같은 도심 대기 CO₂와 바다 pH를 각각 3번 잰 뒤 지금과 견준다.',
    how: '[사회의 선택 고르기]를 눌러 학습지 [나의 행동] 맨 위에서 시나리오를 고르세요(현재에서만 바꿀 수 있어요). 그다음 [2100년으로 가기]를 누르고 ①과 같은 자리에서 재세요.',
    btns: [{ act: 'sheet', label: '사회의 선택 고르기' }, { act: 'go', year: FUTURE_YEAR, branch: 'base', label: '2100년으로 가기' }],
    fields: [{ key: '고른 시나리오와 지금과의 차이', ph: '어떤 시나리오를 골랐나요? 지금과 2100년의 CO₂·pH는 얼마나 다른가요? 계측 오차보다 큰가요?', diff: true }] },
  { id: 'act_cafe', no: '③', title: '③ 텀블러는 몇 번 써야 할까', concept: '미니게임 · 초록잔 카페',
    goal: '카페에서 음료를 한 번 받고 결과 카드의 \'본전 약 130~140번\'을 본 뒤, 내 텀블러 사용 습관을 쓴다.',
    how: '[카페 위치 보기]를 누르면 미니맵에 카페가 표시돼요. 일회용 컵이든 텀블러든 한 번 받으면 돼요.',
    btns: [{ act: 'minigame', id: 'tumbler', label: '카페 위치 보기' }], src: 'tumbler_breakeven',
    fields: [{ key: '내 텀블러 사용 습관', ph: '텀블러를 몇 번쯤 썼나요? 130번을 넘기려면 어떻게 써야 할까요?', diff: true }] },
  { id: 'act_recycle', no: '④', title: '④ 헷갈리는 분리배출', concept: '미니게임 · 분리배출장',
    goal: '분리배출장에서 한 판을 하고, 틀린 품목 하나를 골라 왜 그런지 쓴다.',
    how: '[분리배출장 위치 보기]를 누르면 미니맵에 표시돼요. 다 맞혔다면 가장 헷갈렸던 품목을 쓰세요.',
    btns: [{ act: 'minigame', id: 'recycle', label: '분리배출장 위치 보기' }],
    fields: [{ key: '틀린 품목', ph: '품목 이름' }, { key: '왜 그런지', ph: '왜 그 수거함이 아닌가요? 준비(헹구기·라벨 떼기)는?', diff: true }] },
];
// 두 묶음의 평균 차이와 '계측 오차로 생길 수 있는 차이'(두 평균, 약 95 % — 2 × √(sa²/na + sb²/nb)).
//   s = max(계측기 재현성 σ, 그 묶음의 표본표준편차) — 자리마다 값이 조금씩 달라 흩어짐이 σ보다 크면 그쪽을 쓴다(보수적으로).
//   기준은 F4 '재서 구분할 수 있나요?'(fp_detect_n)와 같은 2σ 어림이다.
function meanGap(a, b, sigma) {
  if (!a.length || !b.length) return null;
  const st = v => {
    const n = v.length, m = v.reduce((x, y) => x + y, 0) / n;
    const sd = n > 1 ? Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1)) : 0;
    return { n, m, s: Math.max(sigma, sd) };
  };
  const A = st(a), B = st(b), d = B.m - A.m, err = 2 * Math.sqrt(A.s ** 2 / A.n + B.s ** 2 / B.n);
  return { na: A.n, nb: B.n, ma: A.m, mb: B.m, d, err, distinct: Math.abs(d) > err };
}
// ② 의 2100년 기록 고르기: 기준 미래 · '우리 도시' 아님 · 도심 CO₂ 또는 바다 pH 를 시나리오(path 앞 조각)로 묶어 가장 많이 채운 하나
function futureSet(rows) {
  const by = new Map();
  for (const r of rows) {
    if (r.year !== FUTURE_YEAR || r.branch !== 'base' || isCity(r) || !(isCityCO2(r) || isPH(r))) continue;
    const k = pathPart(r, 0);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  let best = { path: null, co2: [], ph: [], score: -1 };
  for (const [path, list] of by) {
    const co2 = list.filter(isCityCO2), ph = list.filter(isPH);
    const score = Math.min(co2.length, MEASURE_GOAL) + Math.min(ph.length, MEASURE_GOAL);
    if (score >= best.score) best = { path, co2, ph, score };
  }
  return best;
}
// 순수: 저장값(fp) + 측정 기록(rows) → 과제마다 { task, a, subs[{label, ok, n?, goal?}], frac, done, gap?, path? }
//   sig = 계측기 재현성 { co2, ph }(fp-tools.js TOOL_SPEC 의 sigma — actionProgress 가 넘긴다. 검사에서는 직접 넘긴다)
function actionTaskProgress(fp, rows, sig) {
  const tasks = (fp && fp.tasks) || {}, log = (fp && fp.actions && fp.actions.minigameLog) || {};
  const S = sig || { co2: 0, ph: 0 };
  rows = rows || [];
  const val = r => r.value;
  return ACT_TASKS.map(t => {
    const a = tasks[t.id] || { obs: {} }, obs = a.obs || {};
    let subs = [], gap = null, path = null;
    if (t.id === 'future_measure') {
      const f = futureSet(rows), now = INQUIRY[0].subs;
      path = f.path;
      subs.push({ label: '2100년 도심 CO₂', n: f.co2.length, goal: MEASURE_GOAL, ok: f.co2.length >= MEASURE_GOAL },
        { label: '2100년 바다 pH', n: f.ph.length, goal: MEASURE_GOAL, ok: f.ph.length >= MEASURE_GOAL });
      gap = { co2: meanGap(rows.filter(now[0].test).map(val), f.co2.map(val), S.co2), ph: meanGap(rows.filter(now[1].test).map(val), f.ph.map(val), S.ph) };
    }
    if (t.id === 'act_cafe') subs.push({ label: '카페 1회', ok: Array.isArray(log.cafe) && log.cafe.length > 0 });
    if (t.id === 'act_recycle') subs.push({ label: '분리배출 한 판', ok: Array.isArray(log.recycle) && log.recycle.length > 0 });
    subs.push(...t.fields.map(f => ({ label: f.key, ok: !!String((f.diff ? a.diff : obs[f.key]) || '').trim() })));
    const frac = subs.reduce((x, s) => x + (s.goal ? Math.min(s.n, s.goal) / s.goal : s.ok ? 1 : 0), 0) / subs.length;
    return { task: t, a, subs, frac, done: subs.every(s => s.ok), gap, path };
  });
}
FPField.ACT_TASKS = ACT_TASKS;
FPField.actionTaskProgress = actionTaskProgress;
FPField.meanGap = meanGap;
// 탐험 지도·미션 칸(FPSociety.missionItems)이 읽는다
FPField.actionProgress = function () {
  let fp = {};
  try { fp = WorksheetStore.readFp(); } catch (e) { fp = {}; }
  const T = typeof TOOL_SPEC !== 'undefined' ? TOOL_SPEC : null;   // 계측기 재현성(fp-tools.js) — fp_detect_n 과 같은 σ
  return actionTaskProgress(fp, this.rows, { co2: T ? T.co2.sigma : 0, ph: T ? T.ph.sigma : 0 });
};
function setActTask(id, patch) {
  const t = ACT_TASKS.find(x => x.id === id);
  try {
    WorksheetStore.updateFp(fp => {
      const cur = fp.tasks[id] || { id, title: t.title, link: ACT_LINK, obs: {} };
      Object.assign(cur, patch, { title: t.title, link: ACT_LINK, scenario: typeof FPScenario !== 'undefined' ? scenarioTag() : '', time: new Date().toISOString() });
      fp.tasks[id] = cur;
    });
  } catch (e) { /* 저장이 막히면 이번 화면 동안만 */ }
}
// 저장된 제목이 지금 과제 정의와 다르면(예전 번호 ⑩⑪) 새 제목으로 — 조감 [기록]·엑셀이 저장된 제목을 보이므로. 다를 때만 쓴다
FPField.syncTaskTitles = function () {
  let old = {};
  try { old = WorksheetStore.readFp().tasks || {}; } catch (e) { return; }
  if (!ACT_TASKS.some(t => old[t.id] && old[t.id].title !== t.title)) return;
  try { WorksheetStore.updateFp(fp => { for (const t of ACT_TASKS) if (fp.tasks[t.id]) fp.tasks[t.id].title = t.title; }); } catch (e) { /* 메모리 */ }
};
// ② 의 '기록 평균 차이 vs 계측 오차' 한 줄. 판정과 무관한 안내 — 차이가 오차보다 작으면 그대로 말한다
function gapLine(g, path) {
  if (!g || (!g.co2 && !g.ph)) return '';
  const sg = (v, dec) => (Math.abs(v) < 0.5 * 10 ** -dec ? (0).toFixed(dec) : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(dec));
  const one = (name, x, unit, dec) => (x ? `${name} 지금 ${x.ma.toFixed(dec)}(${x.na}회) → 2100년 ${x.mb.toFixed(dec)}(${x.nb}회), 차이 <b>${sg(x.d, dec)}${unit}</b>`
    + `(계측 오차 약 ±${x.err.toFixed(dec)}${unit}) — ${x.distinct ? '구분할 수 있어요' : '구분할 수 없어요'}` : '');
  const name = path ? (PATH_KO[path] || path) : '';
  return `<p class="t-line"><b>기록 평균${name ? ` · ${name}` : ''}</b> ${[one('CO₂', g.co2, ' ppm', 1), one('pH', g.ph, '', 3)].filter(Boolean).join(' · ')}`
    + `${typeof srcButton === 'function' ? srcButton('fp_detect_n') : ''}</p>`;
}
FPField.renderActionTasks = function () {
  const box = document.getElementById('actTasks');
  if (!box || box.contains(document.activeElement)) return;   // 글을 쓰는 중에는 다시 그리지 않는다(커서가 튄다)
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const prog = this.actionProgress();
  box.innerHTML = prog.map(p => {
    const t = p.task, obs = p.a.obs || {};
    const btns = t.btns.map(b => `<button class="btn ${b.act === 'go' ? 'btn--time' : 'btn--nav'} btn--sm" type="button" data-act-btn="${b.act}"`
      + (b.act === 'go' ? ` data-year="${b.year}" data-branch="${b.branch}"` : '') + (b.id ? ` data-mg="${b.id}"` : '') + `>${esc(b.label)}</button>`).join(' ');
    let extra = t.id === 'future_measure' ? gapLine(p.gap, p.path) : '';
    if (t.id === 'act_recycle' && typeof FPActions !== 'undefined' && FPActions.lastLog) {
      // 최근 판에서 첫 시도에 못 맞힌 품목 — 고를 거리를 바로 보인다
      const last = FPActions.lastLog('recycle'), wrong = last ? (last.items || []).filter(x => x.score < 1).map(x => x.name) : [];
      if (last) extra += `<p class="t-line">최근 판(${last.round}번째)에서 첫 시도에 못 맞힌 품목: ${wrong.length ? esc(wrong.join(' · ')) : '없어요 — 다 맞혔어요'}</p>`;
    }
    return `<div class="task-card field-task act-task${p.done ? ' done' : ''}" data-at="${t.id}">` +
      `<div class="t-head"><span class="t-title">${esc(t.title)}</span><span class="t-badge">${p.done ? '✓ 완료' : Math.round(p.frac * 100) + '%'}</span></div>` +
      `<div class="t-concept">${esc(t.concept)}</div>` +
      `<p class="t-line"><b>목표</b> ${esc(t.goal)}${t.src && typeof srcButton === 'function' ? srcButton(t.src) : ''}</p>` +
      `<p class="t-line"><b>방법</b> ${esc(t.how)} ${btns}</p>${extra}` +
      t.fields.map(f => `<label class="ft-diff"><span>${esc(f.key)}</span><textarea rows="2" data-key="${esc(f.key)}"${f.diff ? ' data-diff' : ''} placeholder="${esc(f.ph)}">${esc(f.diff ? p.a.diff : obs[f.key])}</textarea></label>`).join('') +
      `<div class="t-subs">${p.subs.map(s => `<span class="t-sub${s.ok ? ' ok' : ''}">${esc(s.label)}${s.goal ? ` ${Math.min(s.n, s.goal)}/${s.goal}` : ''}</span>`).join('')}</div></div>`;
  }).join('');
  if (typeof Icons !== 'undefined' && Icons.fill) Icons.fill(box);
};
// 글 칸·버튼 (한 번만 연결 — 카드는 다시 그려도 상자는 그대로)
FPField.bindActionTasks = function () {
  const box = document.getElementById('actTasks');
  if (!box || box.dataset.atBound) return;
  box.dataset.atBound = '1';
  box.addEventListener('input', e => {
    const card = e.target.closest('[data-at]');
    if (!card || !e.target.dataset.key) return;
    const id = card.dataset.at;
    let a = { obs: {} };
    try { a = WorksheetStore.readFp().tasks[id] || a; } catch (err) { /* 빈 답 */ }
    if (e.target.hasAttribute('data-diff')) setActTask(id, { diff: e.target.value });
    else setActTask(id, { obs: { ...(a.obs || {}), [e.target.dataset.key]: e.target.value } });
  });
  box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement)) this.renderTasks(); }, 0));
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act-btn]');
    if (!b) return;
    const kind = b.dataset.actBtn;
    if (kind === 'go' && typeof FPScenario !== 'undefined') {
      const y = Number(b.dataset.year), br = b.dataset.branch;
      // '나의 미래'는 행동을 하나 이상 골라야 열린다 — 닫혀 있으면 goTo 가 기준 미래로 가므로 그 사실을 알린다(F2 [미래 보러 가기]와 같은 말)
      if (br === 'mine' && typeof FPTimeline !== 'undefined' && !FPTimeline.mineEnabled) this.toast('행동을 하나 이상 고르면 \'나의 미래\'가 열려요 — 지금은 기준 미래로 갑니다', 3200);
      FPScenario.goTo(y, br);
    }
    if (kind === 'sheet' && typeof FPSheet !== 'undefined') FPSheet.show('actions', true);
    if (kind === 'minigame' && typeof FPActions !== 'undefined' && typeof FPActions.minigameHook === 'function') FPActions.minigameHook(b.dataset.mg);
  });
};

FPField.taskProgress = function () {
  return INQUIRY.map(t => {
    const subs = t.subs.map(s => {
      const n = this.rows.reduce((a, r) => a + (s.test(r) ? 1 : 0), 0);
      return { label: s.label, goal: s.goal, n, ok: n >= s.goal };
    });
    const need = subs.reduce((a, s) => a + s.goal, 0);
    const have = subs.reduce((a, s) => a + Math.min(s.n, s.goal), 0);
    return { task: t, subs, frac: have / need, done: subs.every(s => s.ok) };
  });
};
// 새로 완료된 과제가 있으면 한 번만 알려 준다
FPField.checkTasks = function () {
  for (const p of this.taskProgress()) {
    if (p.done && !this._doneTasks.has(p.task.id)) {
      this._doneTasks.add(p.task.id);
      this.toast(`✅ 탐구 과제 ${p.task.title} 완료 — 학습지(F) [기록] 탭에서 평균을 비교해 보세요.`, 6500);
    }
  }
};
FPField.renderTasks = function () {
  const box = document.getElementById('fieldTasks');
  if (!box || box.contains(document.activeElement)) return;   // 현장 과제 글을 쓰는 중에는 다시 그리지 않는다
  const prog = this.taskProgress();
  const doneN = prog.filter(p => p.done).length;
  this.updateBadge();
  const intro = document.getElementById('fieldTaskIntro');
  if (intro) {
    // 4차 보완 4: 과제 다섯의 순서를 처음에 한 번 보이고, ① 을 시작하는 법을 적는다
    intro.innerHTML = !this.rows.length
      ? '<b>어디서부터?</b> ①부터 시작하세요. 키 <b>3</b>으로 CO₂센서를 들고 도심(건물 사이) 공기를 겨눠 좌클릭합니다. ' +
        '표시창 아래 막대가 다 차면 값이 학습지 [기록]에 자동으로 기록되고, 아래 카드의 진행도가 올라갑니다. 그다음 키 <b>2</b> pH미터로 바다를 재세요.'
      : (doneN === prog.length
        ? '<b>① 지금 재기를 마쳤습니다.</b> 이제 ② — 사회의 선택(시나리오)을 고르고 2100년으로 가서 같은 것을 재세요.'
        : '<b>① 진행 중.</b> 회색 칸이 남은 조건입니다. 같은 지점을 여러 번 재야 하는 이유는 계측기 오차 때문입니다 — 한 번 잰 값은 못 믿습니다.');
  }
  box.innerHTML = prog.map(p => {
    const t = p.task;
    return `<div class="task-card${p.done ? ' done' : ''}" data-it="${t.id}">` +   // data-it: 미션 칸 [학습지에서 보기]가 이 카드로 스크롤
      `<div class="t-head"><span class="t-title">${t.title}</span>` +
      `<span class="t-badge">${p.done ? '✓ 완료' : Math.round(p.frac * 100) + '%'}</span></div>` +
      `<div class="t-concept">${t.concept}</div>` +
      `<p class="t-line"><b>목표</b> ${t.goal}</p>` +
      `<p class="t-line"><b>조건</b> ${t.how}</p>` +
      `<div class="t-bar"><i style="width:${(p.frac * 100).toFixed(0)}%"></i></div>` +
      `<div class="t-subs">${p.subs.map(s =>
        `<span class="t-sub${s.ok ? ' ok' : ''}">${s.label} ${Math.min(s.n, s.goal)}/${s.goal}</span>`).join('')}</div>` +
      `<p class="t-think">생각해 볼 것: ${t.think}</p>` +
      `</div>`;
  }).join('');
  this.renderActionTasks();  // 4차 보완 4: 과제 ②③④ (#actTasks)
  if (typeof FPSociety !== 'undefined' && FPSociety.renderTasks) FPSociety.renderTasks();   // 탐험 지도(다섯 과제) · 과제 ⑤ 미래 정책
};
// ── 통계: 같은 지점 종류를 반복 측정했을 때의 평균과 표준편차 ────────────────
// 계측기에 재현성 오차를 넣어 둔 이유가 여기 있다. 한 번 잰 값은 못 믿고,
// 여러 번 재서 평균을 내야 참값에 가까워진다는 걸 표로 보게 하려는 것이다.
// 해수 분석기 기록 한 줄은 용존CO2·DIC·Ω·수온 네 항목으로 펼쳐서 센다.
// 4차 E3: (연도, 갈래, 구역, 지점, 항목)으로 묶는다 — 다른 해 값끼리 평균하면 '반복측정'이 아니라 서로 다른 세계를 섞은 값이 된다.
// 경로(path)도 묶음 키에 넣는다: 현재까지는 늘 같은 값이라 지시서의 다섯 키와 같고, 미래는 고른 경로가 다르면 따로 센다(F3 대비).
FPField.summary = function () {
  const g = new Map();
  const add = (r, item, kindKo, unit, dec, v) => {
    const key = [r.year, r.branch, r.path, r.zone, r.spotKo, item].join('|');
    if (!g.has(key)) g.set(key, { year: r.year, branch: r.branch, branchKo: r.branchKo, path: r.path, zone: r.zone, kindKo, spotKo: r.spotKo, unit, dec, v: [] });
    g.get(key).v.push(v);
  };
  for (const r of this.rows) {
    if (r.sw) {
      for (const ch of SW_CH) add(r, r.kind + ch.key, ch.ko, ch.unit, ch.dec, r.sw[ch.key]);
    } else {
      add(r, r.kind, r.kindKo, r.unit, r.unit === 'ppm' ? 0 : 2, r.value);
    }
  }
  const out = [];
  for (const s of g.values()) {
    const n = s.v.length;
    const mean = s.v.reduce((a, b) => a + b, 0) / n;
    // 표본표준편차(n-1). 측정 자료를 다룰 때 쓰는 쪽이다.
    const sd = n > 1 ? Math.sqrt(s.v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
    out.push({ ...s, n, mean, sd });
  }
  out.sort((a, b) => a.kindKo.localeCompare(b.kindKo) || a.spotKo.localeCompare(b.spotKo) || a.year - b.year
    || String(a.branch).localeCompare(String(b.branch)) || String(a.path).localeCompare(String(b.path)));   // 같은 지점의 여러 해가 나란히 — 비교하기 쉽게
  return out;
};

// ── 횡단 조사 ───────────────────────────────────────────────────────────────
// 해안에서 도심까지 일직선으로 걸으며 일정 간격마다 측정하는, 야외조사의 기본 설계.
// 시작점을 잡아 두면 이후 측정이 '시작점으로부터의 거리'와 함께 기록되고,
// 거리-값 그래프가 그려진다. 도시 열섬은 이 그래프 한 장으로 끝난다.
FPField.startTransect = function () {
  const p = FPPlayer.pos;
  this.transect = {
    x0: p.x, z0: p.z,
    // 측정 항목별로 따로 모은다. 온도와 CO2를 한 축에 겹쳐 그리면 눈금이 무의미해지지만,
    // 처음 찍힌 항목으로 고정해 버리면 그 뒤 다른 도구로 잰 값이 전부 조용히 버려진다.
    // (실제로 그랬다: 앞선 CO2 측정 하나 때문에 온도 17점이 통째로 사라졌다.)
    // 한 번 걸으면서 온도도 재고 CO2도 재는 편이 조사로서도 자연스럽다.
    byKind: new Map(),
    startedAt: new Date().toISOString(),
  };
  this.refresh();
};
// 해안선 평행 조사 프리셋: 빙하 냉수대 → 개방 해역. 시작점을 내 자리 대신 가장 가까운
// 유빙 중심에 둔다. 해수 분석기로 재면 거리-수온·Ω 그래프가 한 장에 같이 그려진다.
FPField.startCoastTransect = function () {
  const p = FPPlayer.pos;
  let best = null, bd = Infinity;
  for (const ice of FPWorld.iceMeshes) {
    const c = ice.userData.collider;
    if (!c) continue;
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < bd) { bd = d; best = c; }
  }
  if (!best) return this.startTransect();
  this.transect = {
    x0: best.x, z0: best.z, preset: 'coast',
    byKind: new Map(),
    startedAt: new Date().toISOString(),
  };
  this.refresh();
};
FPField.addTransectPoint = function (row) {
  const T = this.transect;
  if (!T.byKind.has(row.kind)) T.byKind.set(row.kind, []);
  const arr = T.byKind.get(row.kind);
  const d = Math.hypot(row.x - T.x0, row.z - T.z0) * 50;   // 1유닛 = 50m
  arr.push({ d, v: row.value, t: row.sw ? row.sw.temp : null, spotKo: row.spotKo, zone: row.zone });
  arr.sort((a, b) => a.d - b.d);
};
// 그래프에 그릴 계열: 지금 들고 있는 도구의 항목을 우선하되, 그게 부족하면 점이 가장 많은 쪽.
FPField.transectSeries = function () {
  const T = this.transect;
  if (!T) return null;
  // 해안선 평행 조사는 수온·Ω를 한 장에 보려는 조사라 해수 분석기 계열을 먼저 그린다
  if (T.preset === 'coast' && T.byKind.get('sea') && T.byKind.get('sea').length >= 2) {
    return { kind: 'sea', points: T.byKind.get('sea') };
  }
  const held = FPTools.slots[FPTools.selected];
  if (held && T.byKind.get(held.kind) && T.byKind.get(held.kind).length >= 2) {
    return { kind: held.kind, points: T.byKind.get(held.kind) };
  }
  let best = null;
  for (const [kind, points] of T.byKind) {
    if (!best || points.length > best.points.length) best = { kind, points };
  }
  return best;
};
FPField.endTransect = function () {
  this.transect = null;
  this.refresh();
};

// ── 화면 ────────────────────────────────────────────────────────────────────
FPField.init = function () {
  // 4차 D3: 내용이 그려질 자리는 학습지 패널(#sheet) — 열고 닫기·탭 전환은 FPSheet(fp-sheet.js)
  this.el = document.getElementById('sheet');
  this.badge = document.getElementById('fieldBadge');
  // 4차 G1: 지난 기록을 저장소에서 되살린다(새로 고쳐도 [기록]·과제 진행도·미니맵 점이 그대로). 이미 끝난 과제는 다시 알리지 않는다
  this.rows.push(...FieldStore.loadRecords());
  for (const p of this.taskProgress()) if (p.done) this._doneTasks.add(p.task.id);
  // 내보내기는 FPExport(fp-export.js). 지우기는 되돌릴 수 없으므로 확인을 받는다
  document.getElementById('fieldXlsxBtn').addEventListener('click', () => FPExport.xlsx());
  document.getElementById('fieldCsvBtn').addEventListener('click', () => FPExport.csv());
  document.getElementById('fieldClearBtn').addEventListener('click', () => {
    if (!this.rows.length) return;
    if (!confirm(`측정 기록 ${this.rows.length}건을 모두 지울까요? 지운 기록은 되돌릴 수 없어요 — 먼저 엑셀로 내보내 두세요.`)) return;
    this.clear();
  });
  document.getElementById('fieldTransectBtn').addEventListener('click', () => {
    if (this.transect) this.endTransect(); else this.startTransect();
  });
  document.getElementById('fieldCoastBtn').addEventListener('click', () => {
    if (this.transect) this.endTransect(); else this.startCoastTransect();
  });
  this.syncTaskTitles();     // 4차 보완 4: 예전 번호(⑩⑪)로 저장된 카페·분리배출 과제 제목을 ③④ 로
  this.bindActionTasks();    // 과제 ②③④
  // 행동·사회의 선택·미니게임 결과가 바뀌면 ③④ 진행도와 배지 숫자를 고친다(FPActions 는 이 뒤에 저장값을 읽으므로 fp-main 이 한 번 더 refresh)
  if (typeof FPActions !== 'undefined') FPActions.onChange(() => { this.renderActionTasks(); this.updateBadge(); });
  this.refresh();
};

// 짧은 안내 문구. 이스터에그를 처음 발견했을 때 한 번만 띄운다.
FPField.toast = function (msg, ms) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(this._toastT);
  this._toastT = setTimeout(() => el.classList.remove('on'), ms || 5000);
};

// 측정이 기록될 때마다 화면 구석 배지를 잠깐 밝힌다 (패널을 안 열어놔도 남은 걸 알게)
FPField.flash = function () {
  if (!this.badge) return;
  this.badge.classList.add('on');
  clearTimeout(this._flashT);
  this._flashT = setTimeout(() => this.badge.classList.remove('on'), 700);
};

// 4차 E3: 표의 '연도·갈래' 칸 — '2100 기준 미래'. 미래 경로가 현재 정책이 아니면 경로 이름을 덧붙인다(F3 '사회의 선택' 대비)
// 4차 F3: 사회의 선택 다섯(+ 조감에서 가져온 직접 설계). 나의 미래 path = 'mine:선택:규모:행동' — 선택 부분으로 이름을 붙인다
const PATH_KO = { ssp245: '현재 정책', ssp126: '파리협약 2 °C', ssp119: '1.5 °C 탄소중립', ndc: '국가 목표(NDC)',
  custom: '우리가 설계한 사회', aerial: '직접 설계(조감)', mine: '' };
// 참여 규모 짧은 이름(ActionsCore.SCALES 의 id). 40 % 패널 표 칸이라 '세계 — 비슷한 생활을 하는 사람' 대신 '세계'
const SCALE_KO = { me: '나', class: '우리 반', school: '우리 학교', korea: '대한민국', world: '세계' };
function yearCell(r) {
  if (r.year == null) return '';
  const p = r.branch === 'mine' && r.path ? String(r.path).split(':')[1] : String(r.path || '').split(':')[0];
  let extra = (r.branch === 'base' || r.branch === 'mine') && p && p !== 'ssp245' && PATH_KO[p] ? ` (${PATH_KO[p]})` : '';
  // 나의 미래는 참여 규모마다 다른 세계다 — 규모를 안 붙이면 '대한민국'과 '세계'로 잰 두 묶음이 같은 이름으로 나란히 보였다
  // (2026-11-19 사람 확인 F 묶음, 사람 결정 '규모를 붙임'). 화면 표에만 쓰고 저장·내보내기 구조는 그대로다
  if (r.branch === 'mine' && r.path) { const sk = SCALE_KO[String(r.path).split(':')[2]]; if (sk) extra += ` (${sk})`; }
  // 4차 F4: '우리 도시' 참여 중에 잰 기록(path 끝 ':city42')
  const cm = /:city(\d+)$/.exec(String(r.path || ''));
  if (cm) extra += ` (우리 도시 −${cm[1]} %)`;
  return `${r.year} ${r.branchKo || ''}${extra}`;
}
// 4차 F5: 화면 구석 배지·[과제] 탭 숫자 = 과제 전체의 완료 수 — 탐험 지도·미션 칸과 같은 목록(FPSociety.missionItems)으로 세어
//   세 곳의 숫자가 어긋나지 않게 한다(4차 보완 4: 다섯 과제 ①~⑤). 지도가 없으면(검사 등) 측정 과제 ①만
FPField.taskTally = function () {
  if (typeof FPSociety !== 'undefined' && FPSociety.missionItems) {
    let fp = {};
    try { fp = WorksheetStore.readFp(); } catch (e) { fp = {}; }
    const items = FPSociety.missionItems(fp, this.rows);
    return { done: items.filter(x => x.done).length, total: items.length };
  }
  const prog = this.taskProgress();
  return { done: prog.filter(p => p.done).length, total: prog.length };
};
FPField.updateBadge = function () {
  const t = this.taskTally();
  if (this.badge) this.badge.textContent = `기록 ${this.rows.length} · 과제 ${t.done}/${t.total}`;
  const tally = document.getElementById('fieldTaskTally');
  if (tally) tally.textContent = `${t.done}/${t.total}`;
  // 4차 보완 1: 미션 칸(배지를 머리로 품은 오른쪽 위 칸)도 같은 때 고친다 — 기록·글·행동·미니게임·회의실 뒤 모두 이 함수를 거친다
  //   (FPSociety.renderMap 도 끝에서 이 함수를 부른다). 미션 칸은 fp-field 뒤에 읽히므로 부를 때 있는지 본다
  if (typeof FPMission !== 'undefined') FPMission.update();
};
FPField.refresh = function () {
  if (!this.el) return;
  const cnt = document.getElementById('fieldCount');
  if (cnt) cnt.textContent = this.rows.length;
  // 4차 G1: 저장 상한이 찼으면 내보내기 줄 아래에 안내(자동 삭제는 하지 않는다)
  const cap = document.getElementById('fieldCapNote');
  if (cap) cap.hidden = this.rows.length < RECORD_MAX;
  this.updateBadge();
  this.renderTasks();
  const tb = document.getElementById('fieldTBody');
  if (tb) {
    const recent = this.rows.slice(-12).reverse();
    tb.innerHTML = recent.length ? recent.map(r =>
      `<tr><td>${r.n}</td><td>${yearCell(r)}</td><td>${r.kindKo}</td><td>${r.spotKo}</td>` +
      `<td class="num">${r.sw ? `Ω ${r.sw.omega.toFixed(2)} · ${r.sw.temp.toFixed(1)}°C`
                               : `${r.value.toFixed(r.unit === 'ppm' ? 0 : 2)} ${r.unit}`}</td>` +
      `<td class="num dim">${(r.x * 50).toFixed(0)}, ${(r.z * 50).toFixed(0)}</td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">아직 기록이 없습니다. 도구를 들고 좌클릭해 측정하세요.</td></tr>';
  }
  const sb = document.getElementById('fieldSummary');
  if (sb) {
    const s = this.summary();
    sb.innerHTML = s.length ? s.map(r =>
      `<tr><td>${yearCell(r)}</td><td>${r.kindKo}</td><td>${r.spotKo}</td><td class="num">${r.n}</td>` +
      `<td class="num">${r.mean.toFixed(r.dec)}</td>` +
      `<td class="num">${r.sd == null ? '—' : '±' + r.sd.toFixed(r.dec + 1)}</td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">같은 해·같은 지점을 두 번 이상 재면 평균과 표준편차가 나옵니다.</td></tr>';
  }
  const tBtn = document.getElementById('fieldTransectBtn');
  if (tBtn) tBtn.textContent = this.transect ? '횡단 조사 종료' : '횡단 조사 시작';
  const cBtn = document.getElementById('fieldCoastBtn');
  if (cBtn) cBtn.style.display = this.transect ? 'none' : '';
  const tState = document.getElementById('fieldTransectState');
  if (tState) {
    if (this.transect) {
      const parts = [...this.transect.byKind].map(([k, v]) => `${KIND_KO[k]} ${v.length}점`);
      const coast = this.transect.preset === 'coast';
      tState.textContent =
        (coast ? '해안선 평행 조사 · 유빙 ' : '시작점 ') +
        `(${(this.transect.x0 * 50).toFixed(0)}, ${(this.transect.z0 * 50).toFixed(0)}) 기준 · ` +
        (parts.length ? parts.join(' · ') : (coast
          ? '유빙 옆 바다부터 개방 해역 쪽으로 멀어지며 4번 해수분석기로 일정 간격마다 재세요'
          : '아직 측정 없음'));
    } else {
      tState.textContent = '시작할 지점에 서서 버튼을 누르고, 일직선으로 걸으며 일정 간격마다 측정하세요. ' +
        '"해안선 평행 조사"는 가장 가까운 유빙을 시작점으로 잡습니다(냉수대 → 개방 해역).';
    }
  }
  this.drawTransect();
};

// 거리-값 그래프. 외부 라이브러리 없이 캔버스에 직접 그린다
// (1인칭 모드는 three.js 말고는 의존성을 안 두는 게 원칙이라서).
FPField.drawTransect = function () {
  const cv = document.getElementById('fieldChart');
  if (!cv) return;
  // 4차 D3: 학습지 칸 폭(40 %)이 화면마다 달라 캔버스 해상도를 보이는 폭에 맞춘다 — 늘이거나 줄이면 13 px 글자가 작아진다.
  // 숨은 탭(폭 0)일 때는 다시 그리지 않는다(탭을 열 때 FPSheet 가 다시 부른다)
  const cssW = Math.round(cv.clientWidth);
  if (!cssW) return;
  if (cv.width !== cssW) cv.width = cssW;
  const c = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  const T = this.transect;
  const series = this.transectSeries();
  const pts = series ? series.points : [];
  const PAD_L = 50, PAD_R = 12, PAD_T = 16, PAD_B = 28;
  // 4차 D1: 야장이 종이 패널로 바뀌어 그래프도 종이 토큰으로 그린다(조감 그래프 작업대와 같은 색 규칙).
  // 글자는 --fs-1(13.2 px) 이상 — 캔버스는 표시 폭과 거의 1:1 이라 올림한 px 를 그대로 쓴다.
  const FS = Math.ceil(Theme.px('--fs-1')), FONT = `${FS}px ${Theme.color('--font-body') || 'sans-serif'}`;

  c.fillStyle = Theme.color('--paper');
  c.fillRect(0, 0, W, H);
  if (pts.length < 2) {
    c.fillStyle = Theme.color('--ink-3');
    c.font = FONT;
    c.textAlign = 'center';
    c.fillText(T ? '두 지점 이상 측정하면 그래프가 그려집니다' : '횡단 조사를 시작하세요', W / 2, H / 2);
    return;
  }
  const dMax = Math.max(...pts.map(p => p.d)) || 1;
  let vMin = Math.min(...pts.map(p => p.v)), vMax = Math.max(...pts.map(p => p.v));
  if (vMax - vMin < 1e-6) { vMax += 1; vMin -= 1; }
  const pad = (vMax - vMin) * 0.15;
  vMin -= pad; vMax += pad;
  const X = d => PAD_L + (d / dMax) * (W - PAD_L - PAD_R);
  const Y = v => H - PAD_B - ((v - vMin) / (vMax - vMin)) * (H - PAD_T - PAD_B);

  // 축 + 눈금
  c.strokeStyle = Theme.color('--rule'); c.lineWidth = 1;
  c.beginPath(); c.moveTo(PAD_L, PAD_T); c.lineTo(PAD_L, H - PAD_B); c.lineTo(W - PAD_R, H - PAD_B); c.stroke();
  c.fillStyle = Theme.color('--ink-3'); c.font = FONT; c.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const v = vMin + (vMax - vMin) * i / 3;
    c.fillText(v.toFixed(1), PAD_L - 5, Y(v) + 4);
    c.strokeStyle = Theme.alpha('--rule', 0.55);
    c.beginPath(); c.moveTo(PAD_L, Y(v)); c.lineTo(W - PAD_R, Y(v)); c.stroke();
  }
  c.textAlign = 'center';
  c.fillText('0', PAD_L, H - 8);
  c.fillText(dMax.toFixed(0) + ' m', W - PAD_R, H - 8);

  // 구역별 점 색: 해양 파랑 / 녹지 초록 / 도심 주황 (theme.css --zone-*)
  const ZC = { ocean: Theme.color('--zone-ocean'), green: Theme.color('--zone-green'), city: Theme.color('--zone-city') };
  c.strokeStyle = Theme.color('--ink-3'); c.lineWidth = 2;
  c.beginPath();
  pts.forEach((p, i) => { const x = X(p.d), y = Y(p.v); i ? c.lineTo(x, y) : c.moveTo(x, y); });
  c.stroke();
  for (const p of pts) {
    c.fillStyle = ZC[p.zone] || Theme.color('--ink-3');
    c.beginPath(); c.arc(X(p.d), Y(p.v), 4, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = Theme.color('--ink-2'); c.font = FONT; c.textAlign = 'left';
  c.fillText(series.kind === 'sea' ? 'Ω (해수 분석기)' : (KIND_KO[series.kind] || ''), PAD_L + 4, PAD_T + 10);

  // 해수 분석기: 같은 점들의 수온을 오른쪽 축으로 겹쳐 그린다 (냉수대에서 멀어질수록 수온↑ Ω↑)
  const tp = series.kind === 'sea' ? pts.filter(p => p.t != null) : [];
  if (tp.length >= 2) {
    let tMin = Math.min(...tp.map(p => p.t)), tMax = Math.max(...tp.map(p => p.t));
    if (tMax - tMin < 1e-6) { tMax += 1; tMin -= 1; }
    const tPad = (tMax - tMin) * 0.15;
    tMin -= tPad; tMax += tPad;
    const YT = v => H - PAD_B - ((v - tMin) / (tMax - tMin)) * (H - PAD_T - PAD_B);
    const SST = Theme.color('--data-sst');   // 수온 = 조감 해수온 그래프와 같은 색
    c.strokeStyle = SST; c.lineWidth = 1.5; c.setLineDash([4, 3]);
    c.beginPath();
    tp.forEach((p, i) => { const x = X(p.d), y = YT(p.t); i ? c.lineTo(x, y) : c.moveTo(x, y); });
    c.stroke(); c.setLineDash([]);
    c.fillStyle = SST;
    for (const p of tp) { c.beginPath(); c.arc(X(p.d), YT(p.t), 3, 0, Math.PI * 2); c.fill(); }
    c.textAlign = 'right'; c.font = FONT;
    c.fillText(`수온 ${tMax.toFixed(1)}°C`, W - PAD_R, PAD_T + 10);
    c.fillText(`${tMin.toFixed(1)}°C`, W - PAD_R, H - PAD_B - 4);
  }
};
