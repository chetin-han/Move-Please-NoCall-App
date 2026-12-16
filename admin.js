/* 저기요 관리자 웹 페이지 — 관리자(app_admins)로 지정된 구글 계정만 데이터가 보임 (서버가 막음) */
const A = document.getElementById('app');
const TABS = [['stats', '현황'], ['inq', '문의 게시판'], ['claims', '번호 도용 신고'], ['users', '사용자'], ['cars', '차량'], ['ann', '공지 보내기']];
const KL = { bug: '고장 신고', improve: '개선 요청', plate: '번호 도용 신고', etc: '기타 문의' };
const IST = { open: '접수', doing: '처리 중', done: '완료' };
const CST = { need_photo: '신고자 사진 대기', wait_owner: '등록자 인증 대기', review: '판정 대기', released: '등록 해제', rejected: '등록 유지', shared: '함께 쓰는 차량', expired: '기한 종료', cancelled: '신고 취소' };
const POSE = { 가위: '✌️', 바위: '✊', 보: '🖐️' };
const dt = t => t ? ymdhm(t) : '-';
const ago = t => { if (!t) return '-'; const m = Math.floor((Date.now() - new Date(t)) / 60000); return m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
const left = t => { const ms = new Date(t) - Date.now(); if (ms <= 0) return '기한 지남'; const h = Math.floor(ms / 3600e3); return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간 남음` : `${h}시간 ${Math.floor(ms % 3600e3 / 60e3)}분 남음`; };

let me = null, tab = (location.hash || '#stats').slice(1), S = null;
let inqF = { st: 'active', kind: '', q: '' }, inqList = [], inqSel = null;
let clF = 'active', clList = [], clSel = null, clUrls = {};
let users = [], uQ = '', carsL = [], cQ = '';
if (!TABS.some(t => t[0] === tab)) tab = 'stats';

function shell(body) {
  const cnt = { inq: S?.inq_open || 0, claims: S?.claims_review || 0 };
  A.innerHTML = `<div class="top"><div class="brand"><img src="icons/icon-192.png?v=2" alt="">저기요 관리자</div>
    <nav class="tabs">${TABS.map(([k, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}${cnt[k] ? `<span class="cnt">${cnt[k]}</span>` : ''}</button>`).join('')}</nav>
    <div class="me">${esc(me?.email || '')}<button data-act="logout">로그아웃</button></div></div>
    <main>${body}</main>`;
}
function gate(title, text, btn) {
  A.innerHTML = `<div class="card gate"><img src="icons/icon-192.png?v=2" alt=""><h1>${title}</h1><p>${text}</p>${btn || ''}</div>`;
}

/* ---------- 현황 ---------- */
function barSVG(rows, key, cls) {
  const W = 560, H = 170, pl = 26, pb = 22, max = Math.max(1, ...rows.map(r => r[key]));
  const bw = (W - pl) / rows.length, ticks = [0, Math.ceil(max / 2), max];
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일별 추이">
    ${ticks.map(t => { const y = (H - pb) - (H - pb - 8) * t / max; return `<line class="grid" x1="${pl}" x2="${W}" y1="${y}" y2="${y}"/><text class="axis" x="${pl - 6}" y="${y + 3}" text-anchor="end">${t}</text>`; }).join('')}
    ${rows.map((r, i) => { const h = (H - pb - 8) * r[key] / max, x = pl + i * bw + bw * .15; return `<rect class="bar ${cls || ''}" x="${x}" y="${H - pb - h}" width="${bw * .7}" height="${h}" rx="2"><title>${r.d} · ${r[key]}</title></rect>`; }).join('')}
    ${rows.map((r, i) => i % 5 === 0 || i === rows.length - 1 ? `<text class="axis" x="${pl + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${r.d.slice(5).replace('-', '/')}</text>` : '').join('')}
  </svg>`;
}
function statsView() {
  if (!S) return '<div class="empty">불러오는 중…</div>';
  const rate = S.req_30d ? Math.round(S.replied_30d / S.req_30d * 100) : 0, m = S.members || {};
  const K = (k, v, s, alert) => `<div class="card kpi${alert ? ' alert' : ''}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s || ''}</div></div>`;
  return `<h2>현황 <span class="sub">${dt(new Date())} 기준</span></h2>
    <div class="kpis">
      ${K('가입자 (구글)', S.users, `최근 7일 +${S.users_7d}`)}
      ${K('등록 차량', S.cars, `차주 ${m.owner || 0} · 공동 ${m.co || 0} · 임시 ${m.temp || 0}`)}
      ${K('알림 등록 사용자', (S.push_app || 0) + (S.push_web || 0), `안드로이드 앱 ${S.push_app || 0} · 웹 ${S.push_web || 0}`)}
      ${K('요청 (최근 7일)', S.req_7d, `최근 30일 ${S.req_30d}건`)}
      ${K('응답률 (30일)', rate + '%', `응답 ${S.replied_30d}건`)}
      ${K('평균 응답 시간', S.avg_reply_s != null ? secs(S.avg_reply_s * 1000) : '-', '요청 → 차주 답장')}
      ${K('처리할 문의', S.inq_open, '접수·처리 중', S.inq_open > 0)}
      ${K('판정 대기 신고', S.claims_review, `진행 중 전체 ${S.claims_open}건`, S.claims_review > 0)}
    </div>
    <div class="charts">
      <div class="card chart"><div class="t">일별 요청 수 <span>최근 30일</span></div>${barSVG(S.daily || [], 'req')}</div>
      <div class="card chart"><div class="t">일별 신규 가입 <span>최근 30일</span></div>${barSVG(S.daily || [], 'users', 'u')}</div>
    </div>
    <p class="muted" style="margin-top:10px;font-size:12px">요청자(QR을 찍은 사람)는 가입 없이 쓰는 임시 계정이라 가입자 수에서 뺐어요 · 임시 계정 ${S.anon}개</p>`;
}
async function loadStats() { const { data, error } = await sb.rpc('admin_stats'); if (error) throw error; S = data; }

/* ---------- 문의 게시판 ---------- */
async function loadInq() {
  let q = sb.from('inquiries').select('*').order('created_at', { ascending: false }).limit(300);
  if (inqF.st === 'active') q = q.neq('status', 'done'); else if (inqF.st !== 'all') q = q.eq('status', inqF.st);
  if (inqF.kind) q = q.eq('kind', inqF.kind);
  const { data, error } = await q; if (error) throw error;
  inqList = data || [];
}
function inqView() {
  const t = inqF.q.trim().toLowerCase(), list = t ? inqList.filter(x => (x.body + ' ' + (x.plate || '') + ' ' + (x.contact || '')).toLowerCase().includes(t)) : inqList;
  const sel = inqList.find(x => x.id === inqSel);
  const chip = (k, l) => `<button class="chip${inqF.st === k ? ' on' : ''}" data-act="inq-st" data-k="${k}">${l}</button>`;
  return `<h2>문의 게시판 <span class="sub">${list.length}건</span></h2>
    <div class="toolbar">${chip('active', '처리할 것')}${chip('open', '접수')}${chip('doing', '처리 중')}${chip('done', '완료')}${chip('all', '전체')}
      <select class="search" id="inq-kind"><option value="">모든 종류</option>${Object.entries(KL).map(([k, l]) => `<option value="${k}"${inqF.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <input class="search" id="inq-q" placeholder="내용·차량번호·이메일 검색 후 Enter" value="${esc(inqF.q)}"></div>
    <div class="split">
      <div class="card" style="overflow:hidden">${list.length ? `<table><thead><tr><th>번호</th><th>종류</th><th>내용</th><th>상태</th><th>접수</th></tr></thead><tbody>
        ${list.map(x => `<tr data-act="inq-sel" data-k="${x.id}" class="${x.id === inqSel ? 'sel' : ''}"><td class="num">${x.id}</td><td><span class="tag gray">${KL[x.kind]}</span></td>
          <td class="clip">${x.plate ? `<b>${esc(x.plate)}</b> · ` : ''}${(x.files || []).length ? `<span title="스크린샷 ${x.files.length}장">🖼 </span>` : ''}${esc(x.body)}</td><td><span class="tag ${x.status}">${IST[x.status]}</span>${x.reply ? ' <span class="muted" title="답변함">↩</span>' : ''}</td><td class="muted">${ago(x.created_at)}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">해당하는 문의가 없어요</div>'}</div>
      <div class="card detail">${sel ? inqDetail(sel) : '<div class="empty">왼쪽에서 문의를 골라 주세요</div>'}</div>
    </div>`;
}
function inqDetail(x) {
  return `<div class="row"><span class="tag gray">${KL[x.kind]}</span><span class="tag ${x.status}">${IST[x.status]}</span><b style="margin-left:auto">#${x.id}</b></div>
    ${x.plate ? `<div class="h">차량번호</div><div><b>${esc(x.plate)}</b>${x.claim_id ? ` · <a href="#claims" data-act="go-claim" data-k="${x.claim_id}">신고 #${x.claim_id} 보기</a>` : ''}</div>` : ''}
    <div class="h">내용</div><div class="body">${esc(x.body)}</div>
    ${(x.files || []).length ? `<div class="h">스크린샷 ${x.files.length}장 <span class="muted">(누르면 크게)</span></div><div class="shots">${x.files.map((p, i) => clUrls[p] ? `<img src="${clUrls[p]}" alt="스크린샷 ${i + 1}" data-act="zoom">` : '<div class="nophoto">불러오는 중</div>').join('')}</div>` : ''}
    <div class="h">보낸 사람</div><div class="meta">답변 이메일: ${x.contact ? `<a href="mailto:${esc(x.contact)}">${esc(x.contact)}</a>` : '없음 (앱 내 답변만)'}<br>계정: ${esc(x.uid.slice(0, 8))}… · 접수 ${dt(x.created_at)}${x.app_info ? `<br>환경: ${esc(x.app_info)}` : ''}</div>
    <div class="h">답변 (사용자 앱 '내 문의 내역'에 보임)</div>
    <textarea id="inq-reply" maxlength="2000" placeholder="답변을 적어 주세요">${esc(x.reply || '')}</textarea>
    <div class="row" style="margin-top:10px">
      <select class="search" id="inq-status">${Object.entries(IST).map(([k, l]) => `<option value="${k}"${(x.reply ? (x.status === 'open' ? 'done' : x.status) : x.status) === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <label class="muted"><input type="checkbox" id="inq-notify" checked> 사용자에게 알림</label>
      <button class="btn" data-act="inq-save" style="margin-left:auto">저장</button>
    </div>${x.replied_at ? `<p class="muted" style="margin-top:8px;font-size:12px">마지막 답변 ${dt(x.replied_at)}</p>` : ''}`;
}

/* ---------- 번호 도용 신고 ---------- */
async function loadClaims() {
  let q = sb.from('plate_claims').select('*, inquiries!plate_claims_inquiry_id_fkey(contact, body)').order('created_at', { ascending: false }).limit(200);
  if (clF === 'active') q = q.in('status', ['need_photo', 'wait_owner', 'review']); else if (clF !== 'all') q = q.eq('status', clF);
  const { data, error } = await q; if (error) throw error;
  clList = data || [];
}
async function fileUrls(paths, bucket) {
  const ps = (paths || []).filter(p => !clUrls[p]); if (!ps.length) return;
  const { data } = await sb.storage.from(bucket).createSignedUrls(ps, 3600);
  (data || []).forEach(d => { if (d.signedUrl) clUrls[d.path] = d.signedUrl; });
}
async function claimUrls(c) {
  const ps = [c.c_photo, c.r_photo].filter(Boolean).filter(p => !clUrls[p]); if (!ps.length) return;
  const { data } = await sb.storage.from('claims').createSignedUrls(ps, 3600);
  (data || []).forEach(d => { if (d.signedUrl) clUrls[d.path] = d.signedUrl; });
}
function claimsView() {
  const sel = clList.find(x => x.id === clSel);
  const chip = (k, l) => `<button class="chip${clF === k ? ' on' : ''}" data-act="cl-f" data-k="${k}">${l}</button>`;
  return `<h2>번호 도용 신고 <span class="sub">신고자 1일 · 등록자 3일 안에 손 모양 인증 사진</span></h2>
    <div class="toolbar">${chip('active', '진행 중')}${chip('review', '판정 대기')}${chip('all', '전체')}</div>
    <div class="split">
      <div class="card" style="overflow:hidden">${clList.length ? `<table><thead><tr><th>번호</th><th>차량번호</th><th>상태</th><th>기한</th><th>접수</th></tr></thead><tbody>
        ${clList.map(x => `<tr data-act="cl-sel" data-k="${x.id}" class="${x.id === clSel ? 'sel' : ''}"><td class="num">${x.id}</td><td><b>${esc(x.plate)}</b></td>
          <td><span class="tag ${x.status}">${CST[x.status]}</span>${x.r_missed ? ' <span class="tag gray">등록자 미응답</span>' : ''}</td>
          <td class="muted">${x.status === 'need_photo' ? left(x.c_deadline) : x.status === 'wait_owner' ? left(x.r_deadline) : '-'}</td><td class="muted">${ago(x.created_at)}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">해당하는 신고가 없어요</div>'}</div>
      <div class="card detail">${sel ? claimDetail(sel) : '<div class="empty">왼쪽에서 신고를 골라 주세요</div>'}</div>
    </div>`;
}
function claimDetail(x) {
  const fig = (who, pose, photo, note, at, missing) => `<figure>${photo && clUrls[photo] ? `<img src="${clUrls[photo]}" alt="${who} 인증 사진" data-act="zoom">` : `<div class="nophoto">${missing}</div>`}
    <figcaption><b>${who}</b> · 요구: <span class="need">왼손 ${esc(pose)} ${POSE[pose] || ''}</span>${at ? `<br><span class="muted">${dt(at)} 제출</span>` : ''}${note ? `<div class="note">${esc(note)}</div>` : ''}</figcaption></figure>`;
  const canDecide = ['wait_owner', 'review'].includes(x.status);
  return `<div class="row"><b style="font-size:17px">${esc(x.plate)}</b><span class="tag ${x.status}">${CST[x.status]}</span>${x.r_missed ? '<span class="tag gray">등록자 3일 미응답</span>' : ''}<b style="margin-left:auto">#${x.id}</b></div>
    <div class="meta" style="margin-top:6px">접수 ${dt(x.created_at)} · 신고자 기한 ${dt(x.c_deadline)}${x.r_deadline ? ` · 등록자 기한 ${dt(x.r_deadline)}` : ''}${x.car_id ? '' : '<br>차량 등록이 이미 없어요'}</div>
    ${x.inquiries?.body ? `<div class="h">신고 사유</div><div class="body">${esc(x.inquiries.body)}</div>` : ''}
    <div class="h">신고자 연락 이메일</div><div class="meta">${x.inquiries?.contact ? `<a href="mailto:${esc(x.inquiries.contact)}">${esc(x.inquiries.contact)}</a>` : '없음'}</div>
    <div class="h">인증 사진 비교 (번호판·왼손·손 모양이 맞는지)</div>
    <div class="photos2">${fig('신고자', x.c_pose, x.c_photo, x.c_note, x.c_at, x.status === 'need_photo' ? '아직 안 올림' : x.decided_at ? '판정 후 삭제됨' : '사진 없음')}
      ${fig('현재 등록자', x.r_pose, x.r_photo, x.r_note, x.r_at, x.status === 'wait_owner' ? '인증 대기 중' : x.r_missed ? '기한 안에 안 올림' : x.decided_at ? '판정 후 삭제됨' : '사진 없음')}</div>
    ${canDecide ? `<div class="h">판정 메모 (양쪽에 보임, 선택)</div><textarea id="cl-note" maxlength="1000" placeholder="예: 신고자 사진에서 번호판과 손 모양이 확인됐어요"></textarea>
    <div class="decide" style="margin-top:10px">
      <button class="btn warn" data-act="cl-decide" data-k="released">신고자 차량이 맞음 → 기존 등록 해제</button>
      <button class="btn ghost" data-act="cl-decide" data-k="shared">둘 다 쓰는 차량 → 공동차주 초대 안내</button>
      <button class="btn ghost" data-act="cl-decide" data-k="rejected">현재 등록자가 맞음 → 등록 유지</button>
    </div>${x.status === 'wait_owner' ? '<p class="muted" style="margin-top:8px;font-size:12px">등록자 인증 기한 전이에요. 가능하면 기한이 지나거나 등록자 사진이 올라온 뒤 판정해 주세요.</p>' : ''}`
    : x.decision_note ? `<div class="h">판정 메모</div><div class="note">${esc(x.decision_note)}</div><p class="muted" style="margin-top:6px">${dt(x.decided_at)} 판정</p>` : ''}`;
}

/* ---------- 사용자 · 차량 ---------- */
async function loadUsers() { const { data, error } = await sb.rpc('admin_users', { q: uQ.trim(), lim: 300 }); if (error) throw error; users = data || []; }
function usersView() {
  return `<h2>사용자 <span class="sub">구글로 가입한 차주 ${users.length}명 (최근 순)</span></h2>
    <div class="toolbar"><input class="search" id="u-q" placeholder="이메일·이름 검색 후 Enter" value="${esc(uQ)}"></div>
    <div class="card" style="overflow:hidden">${users.length ? `<table><thead><tr><th>이메일</th><th>이름</th><th>가입</th><th>최근 로그인</th><th class="num">연결 차량</th><th>알림</th></tr></thead><tbody>
      ${users.map(u => `<tr><td>${esc(u.email || '')}</td><td>${esc(u.name || '')}</td><td class="muted">${dt(u.created_at)}</td><td class="muted">${ago(u.last_sign_in_at)}</td><td class="num">${u.cars}</td><td>${u.push ? '<span class="tag">켜짐</span>' : '<span class="tag gray">없음</span>'}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">사용자가 없어요</div>'}</div>`;
}
async function loadCars() { const { data, error } = await sb.rpc('admin_cars', { q: cQ.trim() }); if (error) throw error; carsL = data || []; }
function carsView() {
  return `<h2>차량 <span class="sub">${carsL.length}대</span></h2>
    <div class="toolbar"><input class="search" id="c-q" placeholder="차량번호 검색 후 Enter (예: 4527)" value="${esc(cQ)}"></div>
    <div class="card" style="overflow:hidden">${carsL.length ? `<table><thead><tr><th>차량번호</th><th>애칭</th><th>모델</th><th>차주 이메일</th><th class="num">함께 쓰는 사람</th><th>등록</th><th>최근 요청</th><th class="num">30일 요청</th></tr></thead><tbody>
      ${carsL.map(c => `<tr><td><b>${esc(c.plate)}</b></td><td>${esc(c.nickname || '')}</td><td>${esc([c.maker, c.model].filter(Boolean).join(' '))}</td><td>${esc(c.owner_email || '')}</td><td class="num">${c.members}</td><td class="muted">${dt(c.created_at)}</td><td class="muted">${ago(c.last_req)}</td><td class="num">${c.req_30d}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">차량이 없어요</div>'}</div>`;
}

/* ---------- 공지 ---------- */
function annView() {
  return `<h2>공지 보내기 <span class="sub">알림을 켠 사용자 폰으로 앱 알림을 보내요</span></h2>
    <div class="card ann">
      <label class="muted">제목 (60자)</label><input id="an-t" maxlength="60" value="저기요 안내">
      <label class="muted" style="display:block;margin-top:12px">내용 (160자)</label><textarea id="an-b" maxlength="160" placeholder="예: 오늘 밤 11시~11시 10분 점검이 있어요."></textarea>
      <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="an-send" data-k="me">나에게 먼저 보내기</button>
        <button class="btn" data-act="an-send" data-k="all" style="margin-left:auto">전체 발송 (${(S?.push_app || 0) + (S?.push_web || 0)}명)</button></div>
    </div>`;
}

/* ---------- 화면 그리기 ---------- */
async function show(reload) {
  try {
    if (!S || reload) await loadStats();
    if (tab === 'inq') { if (reload || !inqList.length) await loadInq(); const s = inqList.find(x => x.id === inqSel); if (s) await fileUrls(s.files, 'inquiry-files'); }
    if (tab === 'claims') { if (reload || !clList.length) await loadClaims(); const s = clList.find(x => x.id === clSel); if (s) await claimUrls(s); }
    if (tab === 'users' && (reload || !users.length)) await loadUsers();
    if (tab === 'cars' && (reload || !carsL.length)) await loadCars();
  } catch (e) { toast('불러오지 못했어요: ' + (e.message || e), 4000); }
  const y = scrollY;
  shell(tab === 'stats' ? statsView() : tab === 'inq' ? inqView() : tab === 'claims' ? claimsView() : tab === 'users' ? usersView() : tab === 'cars' ? carsView() : annView());
  scrollTo(0, y);
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  me = session?.user || null;
  if (!me || me.is_anonymous && !DEV) { gate('저기요 관리자', '관리자로 지정된 구글 계정으로 로그인해 주세요.', '<button class="btn" data-act="login">구글 계정으로 로그인</button>'); return; }
  const { data: ok } = await sb.rpc('is_admin');
  if (!ok) { gate('관리자만 볼 수 있어요', `${esc(me.email || '이 계정')}은 관리자로 지정되지 않았어요.`, '<button class="btn ghost" data-act="logout">다른 계정으로 로그인</button>'); return; }
  await show(true);
  setInterval(() => { if (!document.hidden && (tab === 'stats' || tab === 'inq' || tab === 'claims') && !document.activeElement?.matches('textarea,input')) show(true); }, 60000);
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab]');
  if (t) { tab = t.dataset.tab; history.replaceState(null, '', '#' + tab); scrollTo(0, 0); await show(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const k = b.dataset.k;
  switch (b.dataset.act) {
    case 'login': await googleLogin(''); break;
    case 'logout': await sb.auth.signOut(); location.reload(); break;
    case 'inq-st': inqF.st = k; inqSel = null; await loadInq(); show(); break;
    case 'inq-sel': inqSel = +k; show(); break;
    case 'inq-save': {
      const x = inqList.find(i => i.id === inqSel); if (!x) break;
      const reply = $('#inq-reply').value.trim(), status = $('#inq-status').value, noti = $('#inq-notify').checked;
      b.disabled = true;
      const { error } = await sb.from('inquiries').update({ reply: reply || null, status }).eq('id', x.id);
      if (error) { b.disabled = false; toast('저장하지 못했어요: ' + error.message, 4000); break; }
      if (noti && reply && reply !== (x.reply || '')) await notify('admin-reply', null, { inquiry_id: x.id });
      toast(noti && reply && reply !== (x.reply || '') ? '저장하고 사용자에게 알렸어요' : '저장했어요'); await show(true); break;
    }
    case 'go-claim': e.preventDefault(); tab = 'claims'; clF = 'all'; clSel = +k; history.replaceState(null, '', '#claims'); await loadClaims(); await show(); break;
    case 'cl-f': clF = k; clSel = null; await loadClaims(); show(); break;
    case 'cl-sel': clSel = +k; show(); break;
    case 'zoom': { const z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = `<img src="${b.src}" alt="">`; z.onclick = () => z.remove(); document.body.appendChild(z); break; }
    case 'cl-decide': {
      const x = clList.find(c => c.id === clSel); if (!x) break;
      const L = { released: `${x.plate}의 기존 등록을 해제할까요?\n차량·요청 기록·함께 쓰는 사람 연결이 지워지고 되돌릴 수 없어요.`, shared: '두 분 모두 쓰는 차량으로 판정하고 공동차주 초대를 안내할까요?', rejected: '현재 등록을 유지하고 신고를 기각할까요?' };
      if (!confirm(L[k])) break;
      b.disabled = true;
      const r = await notify('admin-decide', null, { claim_id: x.id, decision: k, note: $('#cl-note')?.value || '' });
      if (r?.error) { b.disabled = false; toast('판정하지 못했어요: ' + r.error, 4500); break; }
      toast('판정했어요. 양쪽에 결과를 알렸어요', 3500); await show(true); break;
    }
    case 'an-send': {
      const title = $('#an-t').value.trim() || '저기요', text = $('#an-b').value.trim();
      if (!text) { toast('내용을 적어 주세요'); break; }
      if (k === 'all' && !confirm(`알림을 켠 사용자 ${(S?.push_app || 0) + (S?.push_web || 0)}명에게 보낼까요?`)) break;
      b.disabled = true;
      const r = await notify('admin-announce', null, { title, text, to: k });
      b.disabled = false;
      toast(r?.error ? '보내지 못했어요: ' + r.error : `보냈어요 (${r?.sent || 0}건)`, 3500); break;
    }
  }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'inq-kind') { inqF.kind = e.target.value; inqSel = null; await loadInq(); show(); }
});
document.addEventListener('keydown', async e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.target.id === 'inq-q') { inqF.q = e.target.value; show(); }
  if (e.target.id === 'u-q') { uQ = e.target.value; await loadUsers(); show(); }
  if (e.target.id === 'c-q') { cQ = e.target.value; await loadCars(); show(); }
});
start();
