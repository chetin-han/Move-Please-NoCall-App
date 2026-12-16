/* 저기요 시험판 — 차주 앱·요청자 화면이 함께 쓰는 기능 */
const CFG = window.MOVECALL_CONFIG;
/* 내 PC에서 시험할 때만: ?as=a 처럼 붙이면 탭마다 다른 사람으로 로그인 (구글 로그인 없이 익명으로 차주 시험) */
const DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const DEV_AS = DEV ? (new URLSearchParams(location.search).get('as') || sessionStorage.getItem('dev-as') || '') : '';
if (DEV_AS) sessionStorage.setItem('dev-as', DEV_AS);
const sb = window.supabase.createClient(CFG.url, CFG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'movecall-auth' + (DEV_AS ? '-' + DEV_AS : '') }
});

/* ---------- 작은 도우미 ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hhmm = d => { d = new Date(d); return `${d.getHours()}:${pad(d.getMinutes())}`; };
const ymdhm = d => { d = new Date(d); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DAYS = '일월화수목금토';
const dateStr = d => `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일`;
const secs = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
const mmss = ms => { const s = Math.ceil(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
/* 010-1234-5678, 0507 안심번호(0507-1234-5678)는 12자리 */
const fmtPhone = v => {
  const raw = String(v).replace(/\D/g, ''), d = raw.slice(0, /^050/.test(raw) ? 12 : 11);
  if (/^050/.test(d) && d.length > 4) return d.slice(0, 4) + '-' + (d.length > 8 ? d.slice(4, 8) + '-' + d.slice(8) : d.slice(4));
  if (d.length < 4) return d; if (d.length < 8) return d.slice(0, 3) + '-' + d.slice(3); return d.slice(0, 3) + '-' + d.slice(3, d.length - 4) + '-' + d.slice(-4);
};
const phoneOK = v => { const d = String(v).replace(/\D/g, ''); return /^050\d{9}$/.test(d) || /^0\d{8,10}$/.test(d); };
const callTypeOf = v => /^050/.test(String(v).replace(/\D/g, '')) ? 'safe' : 'real';
const setText = (s, v) => $$(s).forEach(e => { if (e.textContent !== String(v)) e.textContent = v; });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isSamsung = /SamsungBrowser/.test(navigator.userAgent);
/* 안드로이드 정식 앱(Firebase 알림): 앱이 시작 주소에 붙여 주는 값
   ?fcm=토큰&np=알림허용&fs=전체화면허용&bo=배터리 제한 없음(1/0, 2.1.0부터)&av=앱 버전&v=notif(설정에서 돌아옴) */
(() => {
  const q = new URLSearchParams(location.search);
  if (!q.get('fcm')) return;
  try {
    sessionStorage.setItem('jg-native', '1');   // 앱으로 연 동안만 '앱 모드' (앱을 지운 뒤 크롬에서 열면 웹 알림으로)
    localStorage.setItem('jg-fcm', q.get('fcm'));
    localStorage.setItem('jg-np', q.get('np') || '1');
    localStorage.setItem('jg-fs', q.get('fs') || '1');
    localStorage.setItem('jg-bo', q.get('bo') || '');
    localStorage.setItem('jg-av', q.get('av') || '');
    if (q.get('v') === 'notif') sessionStorage.setItem('jg-open', 'notif');
  } catch (e) { }
  ['fcm', 'np', 'fs', 'bo', 'av', 'v', 'app'].forEach(k => q.delete(k));
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
})();
/* 앱 버전 비교 (예: appAtLeast('2.1.0')) · 앱의 휴대폰 설정 바로가기 주소 */
const appVer = () => { try { return localStorage.getItem('jg-av') || ''; } catch (e) { return ''; } };
const appAtLeast = v => { const a = appVer().split('.').map(Number), b = v.split('.').map(Number); if (!appVer()) return false; for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return true; };
const appSettingsUrl = to => `intent://open?to=${to}#Intent;scheme=jeogiyo;package=io.github.chetin_han.jeogiyo;end`;
const nativeToken = () => { try { return localStorage.getItem('jg-fcm') || ''; } catch (e) { return ''; } };
const isNativeApp = () => { try { return sessionStorage.getItem('jg-native') === '1' && !!nativeToken(); } catch (e) { return false; } };
/* 앱 알림 등록: 서버에 FCM 토큰 저장 + 이 폰의 웹 알림 구독은 정리(중복 알림 방지) */
async function registerFcm(uid) {
  const t = nativeToken(); if (!t) return false;
  const ep = 'fcm:' + t;
  const { data } = await sb.from('push_subs').select('id').eq('endpoint', ep).eq('user_id', uid).limit(1);
  if (!data?.length) {
    await sb.from('push_subs').delete().eq('endpoint', ep);
    await sb.from('push_subs').insert({ endpoint: ep, sub: { fcm: t }, user_id: uid });
  }
  try {
    const reg = await navigator.serviceWorker?.getRegistration(); const s = reg && await reg.pushManager.getSubscription();
    if (s) { await sb.from('push_subs').delete().eq('endpoint', s.endpoint); await s.unsubscribe(); }
  } catch (e) { }
  return true;
}
const isMobile = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || isIOS;
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canVib = () => !!navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive);
const vib = p => { if (canVib()) try { navigator.vibrate(p); } catch (e) { } };

const LOGO = '<img class="logo" src="icons/icon-192.png?v=2" alt="">';
const BRAND = LOGO + '<span class="wm">저기요</span>';
const clock = ms => { const x = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(x / 60)}:${pad(x % 60)}`; };
const plateHTML = (t, cls) => `<span class="plate${cls ? ' ' + cls : ''}">${esc(t)}</span>`;
/* 사람이 한 말은 따옴표로 */
const sayHTML = (lines, cite, cls) => lines.length ? `<blockquote class="say${cls ? ' ' + cls : ''}">${lines.map(l => '“' + esc(l) + '”').join('<br>')}${cite ? `<cite>${esc(cite)}</cite>` : ''}</blockquote>` : '';

function toast(text, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}

/* ---------- 정해진 문구 ---------- */
const REASONS = { exit: '출차해야 해요', block: '차가 길을 막고 있어요', work: '하역·공사 작업이 있어요', etc: '기타' };
const WHO = { hit: '제가 부딪혔어요', saw: '사고를 목격했어요' };
const WHO_LONG = { hit: '상대 차량 운전자가 직접 알림', saw: '목격자가 알림' };
const FLOORS = ['B4', 'B3', 'B2', 'B1', '1층', '2층', '3층', '4층 이상', '지상·야외'];
/* 기타 알림: 긴급은 맨 위. level = urgent(긴급·반복) / normal(반복) / info(가끔 반복) */
const ETC_GROUPS = [
  { g: '긴급 상황', urgent: true, items: [
    { k: 'child', t: '차 안에 아이·반려동물이 있어요', lv: 'urgent', tel: '119' },
    { k: 'fire', t: '연기·화재·침수가 보여요', lv: 'urgent', tel: '119' },
    { k: 'theft', t: '도난·파손이 의심돼요', lv: 'urgent', tel: '112' }] },
  { g: '차량 상태', items: [
    { k: 'light', t: '라이트·실내등이 켜져 있어요', lv: 'info' },
    { k: 'window', t: '창문·선루프·트렁크가 열려 있어요', lv: 'normal' },
    { k: 'tire', t: '타이어 펑크·바람 빠짐이 보여요', lv: 'info' },
    { k: 'leak', t: '차 밑으로 액체가 새요', lv: 'normal' },
    { k: 'alarm', t: '경보기가 계속 울려요', lv: 'normal' }] },
  { g: '단속·충전', items: [
    { k: 'tow', t: '단속·견인 차량이 왔어요', lv: 'normal' },
    { k: 'fireline', t: '소방차 전용구역·소화전 앞이라 위험해요', lv: 'normal' },
    { k: 'charge', t: '충전 완료, 충전구역을 비워 주세요', lv: 'normal' }] },
  { g: '분실물', items: [{ k: 'lost', t: '차 위·옆에 물건을 두고 가셨어요', lv: 'info' }] }
];
const ETC = Object.fromEntries(ETC_GROUPS.flatMap(g => g.items.map(i => [i.k, i])));
const BB_WHEN = ['방금 전', '1시간 이내', '오늘', '어제', '2~3일 전'];
const BB_WHAT = ['제 차 사고', '사고 목격', '기타 사건'];
/* 차주 답장 (종류별) */
const REPLY_SETS = {
  move: [
    { k: 'now', t: '2분 내로 갈게요', sub: '최대 5분', min: 2, max: 5, icon: '' },
    { k: 'soon', t: '5분 내로 갈게요', sub: '최대 10분', min: 5, max: 10, icon: '' },
    { k: 'ten', t: '10분 내로 갈게요', sub: '최대 15분', min: 10, max: 15, icon: '' },
    { k: 'neutral', t: '중립이에요, 살살 밀어 주세요', sub: '', min: 0, icon: '' },
    { k: 'call_me', t: '전화 주세요', sub: '바로 전화 연결', min: 0, call: true, icon: '' },
    { k: 'cant', t: '지금은 못 가요', sub: '', min: 0, icon: '', alt: true }],
  acc: [
    { k: 'acc_go', t: '확인했어요, 5분 내로 갈게요', sub: '최대 10분', min: 5, max: 10, icon: '' },
    { k: 'acc_call', t: '확인했어요, 전화드릴게요', min: 0, icon: '' },
    { k: 'acc_wait', t: '10분 내로 갈게요, 기다려 주세요', sub: '최대 15분', min: 10, max: 15, icon: '' },
    { k: 'call_me', t: '전화 주세요', sub: '바로 전화 연결', min: 0, call: true, icon: '' }],
  bb: [
    { k: 'bb_check', t: '확인해 볼게요', min: 0, icon: '' },
    { k: 'bb_send', t: '영상이 있어요, 연락드릴게요', min: 0, icon: '' },
    { k: 'call_me', t: '전화 주세요', sub: '바로 전화 연결', min: 0, call: true, icon: '' },
    { k: 'bb_none', t: '그 시간 영상이 없어요', min: 0, icon: '', alt: true }],
  etcUrgent: [
    { k: 'etc_go', t: '5분 내로 가 볼게요', sub: '최대 10분', min: 5, max: 10, icon: '' },
    { k: 'etc_report', t: '신고 부탁드려요 (112·119)', min: 0, icon: '' },
    { k: 'call_me', t: '전화 주세요', sub: '바로 전화 연결', min: 0, call: true, icon: '' },
    { k: 'etc_thx', t: '알려 주셔서 감사해요', min: 0, icon: '', alt: true }],
  etc: [
    { k: 'etc_go', t: '5분 내로 가 볼게요', sub: '최대 10분', min: 5, max: 10, icon: '' },
    { k: 'etc_thx', t: '확인했어요, 감사해요', min: 0, icon: '' },
    { k: 'call_me', t: '전화 주세요', sub: '바로 전화 연결', min: 0, call: true, icon: '' },
    { k: 'etc_known', t: '이미 알고 있어요', min: 0, icon: '', alt: true }]
};
const replySet = r => r.kind === 'etc' ? (r.level === 'urgent' ? REPLY_SETS.etcUrgent : REPLY_SETS.etc)
  : r.kind === 'move' && r.feedback ? REPLY_SETS.move.filter(x => x.k !== 'neutral') : REPLY_SETS[r.kind] || [];
const REP = k => Object.values(REPLY_SETS).flat().find(r => r.k === k);
const FEEDBACK = { pushfail: '밀어봤는데 안 돼요', notneutral: '중립이 아닌 것 같아요', nospace: '밀 공간이 없어요', notyet: '아직 해결되지 않았어요' };
const THANKS = {
  move: ['덕분에 잘 나갔어요, 감사합니다', '빨리 와 주셔서 감사해요', '바쁘신데 고맙습니다'],
  other: ['확인해 주셔서 감사해요', '빠르게 답해 주셔서 감사해요', '좋은 하루 보내세요']
};
/* 채팅은 골라서 보내는 문구 위주 */
const QUICK = {
  r: ['어디쯤 오세요?', '천천히 오셔도 괜찮아요', '조금 급해요', '차 옆에서 기다릴게요', '해결됐어요, 감사합니다'],
  rAcc: ['정말 죄송합니다', '차 옆에서 기다릴게요', '보험 접수할게요', '사진 더 보내 드릴까요?', '연락 기다릴게요'],
  rBb: ['연락 기다릴게요', '영상 받을 방법을 알려 주세요', '급하지 않아요, 편할 때 확인해 주세요', '감사합니다'],
  rEtc: ['확인 부탁드려요', '사진 보내 드릴까요?', '신고했어요', '감사합니다'],
  o: ['전화 주세요', '거의 다 왔어요', '엘리베이터 기다리는 중이에요', '조금만 기다려 주세요', '차 옮겼어요', '죄송합니다, 금방 갈게요'],
  oAcc: ['전화 주세요', '알려 주셔서 감사해요', '지금 내려가고 있어요', '보험사 연락처 보내 주세요', '잠시만 기다려 주세요', '전화드릴게요'],
  oBb: ['전화 주세요', '확인해서 연락드릴게요', '전화번호로 연락드릴게요', '영상이 없네요, 죄송해요', '보험사·경찰에 요청해 주세요'],
  oEtc: ['전화 주세요', '알려 주셔서 감사해요', '지금 가 볼게요', '이미 알고 있어요', '신고 부탁드려요']
};
const quickFor = (r, side) => ({ move: '', acc: 'Acc', bb: 'Bb', etc: 'Etc' }[r.kind] || '');
const QUICK_OF = (r, side) => QUICK[side + quickFor(r)] || QUICK[side];
/* 차주 상태 메시지: 요청자가 편한 마음으로 연락할 수 있게 안심시키는 문구 */
const NEAR_MIN = [1, 3, 5, 10, 15, 20, 30];
const ampm = d => { d = new Date(d); return `${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}:${pad(d.getMinutes())}`; };
const koTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`; };
function statusText(c) {
  if (!c || !c.status_code || !c.status_at) return '';
  if (c.status_code === 'near') {
    if (Date.now() - new Date(c.status_at) > 12 * 3600e3) return '';   // 12시간 지나면 숨김
    return `${c.status_min || 5}분 거리에 있어요. 연락 주시면 바로 갈게요`;
  }
  if (c.status_code === 'custom') {
    if (Date.now() - new Date(c.status_at) > 12 * 3600e3) return '';   // 직접 쓴 말도 12시간 뒤 숨김
    return c.status_text || '';
  }
  if (c.status_code === 'meeting') {
    if (!timeValid(c.status_until, c.status_at, 0)) return '';         // 회의가 끝나면 숨김
    return `${koTime(c.status_until)}까지 회의 중이라 확인이 늦을 수 있어요. 연락 주시면 빨리 올게요`;
  }
  return '';
}
const leaveText = c => timeValid(c.leave_at, c.leave_set_at || c.status_at, 30) ? `${koTime(c.leave_at)}에 나갈 예정이에요` : '';
const STATUS = { ringing: '응답 대기', replied: '답장함', resolving: '해결 확인 중', done: '완료', cancelled: '취소' };
const CALL_LABEL = { safe: '0507 안심번호', real: '휴대폰 번호', none: '전화 받지 않음' };
const ROLE_LABEL = { owner: '본 차주', co: '공동차주', temp: '임시 운전자' };
/* 차종·색상 (모델을 고르면 차종·메이커·모델이 자동으로 채워짐) */
const BODY_TYPES = ['승용', '해치백', 'SUV', '밴', '트럭', '버스', '이륜차', '기타'];
const GENERIC_COLORS = ['흰색', '검정', '회색', '은색', '파랑', '남색', '빨강', '갈색', '베이지', '초록', '노랑', '주황'];
/* 차 설명: "흰색 기아 쏘렌토" (모델이 없으면 "흰색 SUV") */
const carDesc = c => c ? [c.color, c.model ? [c.maker, c.model].filter(Boolean).join(' ') : [c.maker, c.kind].filter(Boolean).join(' ')].filter(Boolean).join(' ') : '';
const carName = c => c ? (c.nickname || c.plate) : '';
const KIND_LABEL = { move: '주차 이동 요청', acc: '사고 알림', bb: '블랙박스 영상 요청', etc: '기타 알림' };
const locText = l => l ? [l.floor, l.zone].filter(Boolean).join(' ') + (l.memo ? ` (${l.memo})` : '') : '';
const headOf = r => r.kind === 'acc' ? `사고 알림 ${r.acc?.name || ''}`.trim()
  : r.kind === 'bb' ? '블랙박스 영상 요청'
  : r.kind === 'etc' ? (ETC[r.sub]?.t || '기타 알림')
  : (REASONS[r.reason] || '이동 요청');

/* ---------- 로그인 ---------- */
/* 차주: 구글 계정 (휴대폰을 바꿔도 내 차를 그대로 쓰고, 공동차주 초대에 필요) */
const backUrl = extra => location.origin + location.pathname + (extra || '');
async function googleLogin(extra) {
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: backUrl(extra) } });
  if (error) throw error;
}
/* 예전 익명 가입 차주: 같은 계정에 구글을 연결해서 차량·기록을 그대로 유지 */
async function linkGoogle(extra) {
  const { error } = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo: backUrl(extra) } });
  if (error) throw error;
}
/* 요청자: 익명 (가입 없이 바로 사용) */
async function ensureUser() {
  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) return session.user;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return data.user;
}

/* ---------- 알림 ---------- */
function notify(kind, request_id, extra) {
  return sb.functions.invoke('notify', { body: { kind, request_id, ...(extra || {}) } })
    .then(r => r.error ? { error: String(r.error.message || r.error) } : r.data)
    .catch(e => ({ error: String(e) }));
}
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map(c => c.charCodeAt(0))); };
/* 알림 진단 (관리 탭에 작게 표시) */
async function pushDiag() {
  const out = { perm: 'Notification' in window ? Notification.permission : '없음', sw: '없음', sub: '없음', app: isStandalone ? '앱' : '브라우저', br: /SamsungBrowser/.test(navigator.userAgent) ? '삼성 인터넷' : /EdgA|Edg\//.test(navigator.userAgent) ? '엣지' : /Chrome\//.test(navigator.userAgent) ? '크롬' : '기타 브라우저', last: localStorage.getItem('jg-push-diag') || '-' };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) { out.sw = '있음'; const s = await reg.pushManager.getSubscription(); out.sub = s ? '있음' : '없음'; } } catch (e) { out.sub = '확인 실패'; }
  return out;
}
/* 알림 상태: 권한 허용 + 구독이 있어야 '켜짐' */
async function pushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') return 'on';   // 권한이 없으면 구독이 있어도 브라우저가 곧 무효로 만듦
  } catch (e) { }
  return Notification.permission === 'granted' ? 'nosub' : 'default';
}
/* 이미 있는 구독을 권한 요청 없이 서버 기록에 맞춤 (계정을 옮긴 경우 등) */
async function syncPush(uid) {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (!sub) return false;
  const j = sub.toJSON();
  const { data } = await sb.from('push_subs').select('id').eq('endpoint', j.endpoint).eq('user_id', uid).limit(1);
  if (data?.length) return true;
  await sb.from('push_subs').delete().eq('endpoint', j.endpoint);
  const { error } = await sb.from('push_subs').insert({ endpoint: j.endpoint, sub: j, user_id: uid });
  return !error;
}
async function enablePush(uid) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return { ok: false, why: isIOS && !isStandalone ? 'ios-not-installed' : 'unsupported' };
  const note = t => { try { localStorage.setItem('jg-push-diag', `${new Date().toLocaleString('ko-KR')} ${t}`); } catch (e) { } };
  let perm = Notification.permission;
  if (perm !== 'granted') perm = await Notification.requestPermission();   // 이미 허용이면 다시 묻지 않음
  if (perm !== 'granted') { note('권한 ' + perm); return { ok: false, why: perm }; }
  let sub;
  try {
    const reg = await navigator.serviceWorker.ready;
    sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(CFG.vapid) });
  } catch (e) { note('구독 실패 ' + (e?.name || '') + ' ' + (e?.message || e)); return { ok: false, why: '구독 실패: ' + (e?.message || e) }; }
  const j = sub.toJSON();
  await sb.from('push_subs').delete().eq('endpoint', j.endpoint);
  const { error } = await sb.from('push_subs').insert({ endpoint: j.endpoint, sub: j, user_id: uid });
  if (error) { note('저장 실패 ' + error.message); return { ok: false, why: error.message }; }
  note('정상 등록');
  return { ok: true };
}

/* ---------- QR ---------- */
function qrMake(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q; }
function qrSVG(text, cls) {
  const q = qrMake(text), n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg class="${cls || 'qr'}" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}
const stickerHTML = url => `<div class="stk"><div class="stk-top">${BRAND}</div>${qrSVG(url, 'qrbig')}<div class="stk-s">QR을 찍으면 차주에게 바로 연락돼요<br>메시지는 전화번호 없이 주고받아요</div></div>`;
async function stickerBlob(url) {
  const W = 600, H = 860, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
  const F = 'Pretendard, "Malgun Gothic", sans-serif';
  try { await document.fonts.load('400 76px Gaegu', '저기요'); } catch (e) { }
  const logo = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'icons/icon-512.png?v=2'; });
  g.fillStyle = '#1B6B4E'; rr(0, 0, W, H, 48); g.fill();
  g.fillStyle = '#fff'; rr(24, 24, W - 48, H - 48, 32); g.fill();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#1C211F'; g.font = `400 76px Gaegu, ${F}`;
  const tw = g.measureText('저기요').width, lx = (W - (84 + 18 + tw)) / 2;
  if (logo) g.drawImage(logo, lx, 58, 84, 84);
  g.fillText('저기요', lx + 102, 102);
  const q = qrMake(url), n = q.getModuleCount(), size = 420, cell = size / n, qx = (W - size) / 2, qy = 176;
  g.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (q.isDark(r, cc)) g.fillRect(qx + cc * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
  g.textAlign = 'center'; g.fillStyle = '#1C211F'; g.font = `800 30px ${F}`; g.fillText('QR을 찍으면 차주에게 바로 연락돼요', W / 2, 668);
  g.fillStyle = '#68716C'; g.font = `500 26px ${F}`; g.fillText('메시지는 전화번호 없이 주고받아요', W / 2, 718);
  return await new Promise(res => c.toBlob(res, 'image/png'));
}

/* ---------- 인쇄용 PDF: A4 한 장에 ① 가로 105×58mm(L형 스탠드용, 반 접는 두 겹) 1장 + ② 세로 55×85mm(포토카드 케이스용) 2장 ---------- */
const PX = 11.811;   // 300dpi 기준 1mm
const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
const CF = 'Pretendard, "Malgun Gothic", sans-serif';
const CARD_TXT = { tag: '이동주차 요청 · 사고 알림', h1: '차를 옮겨야 하면', h2: 'QR을 찍어 주세요', sub: '전화 없이 차주에게 바로 연락돼요' };
async function cardFonts() { try { await Promise.all(['400 80px Gaegu', '800 40px Pretendard', '700 30px Pretendard', '500 26px Pretendard'].map(f => document.fonts.load(f, '저기요 QR'))); } catch (e) { } }
function cardKit(wmm, hmm) {
  const c = document.createElement('canvas'); c.width = Math.round(wmm * PX); c.height = Math.round(hmm * PX);
  const g = c.getContext('2d'), mm = v => v * PX;
  const rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle';
  return { c, g, mm, rr };
}
/* QR 상자(흰 바탕 + 진한 테두리). x,y,box는 mm */
function drawQR(k, url, x, y, box) {
  const { g, mm, rr } = k, quiet = 2.4;
  rr(mm(x - 0.5), mm(y - 0.5), mm(box + 1), mm(box + 1), mm(3)); g.fillStyle = '#1C211F'; g.fill();
  rr(mm(x), mm(y), mm(box), mm(box), mm(2.5)); g.fillStyle = '#fff'; g.fill();
  const q = qrMake(url), n = q.getModuleCount(), cell = Math.floor(mm(box - quiet * 2) / n), qs = cell * n;
  const qx = Math.round(mm(x) + (mm(box) - qs) / 2), qy = Math.round(mm(y) + (mm(box) - qs) / 2);
  g.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(qx + c * cell, qy + r * cell, cell, cell);
}
/* 로고 + 저기요. cx가 있으면 가운데 정렬 */
function drawBrand(k, logo, x, y, s, center) {
  const { g, mm, rr } = k;
  g.font = `400 ${mm(s * 0.95)}px Gaegu, ${CF}`; g.textAlign = 'left'; g.fillStyle = '#1C211F';
  const tw = g.measureText('저기요').width, w = mm(s) + mm(s * 0.3) + tw, sx = center ? (mm(x) - w / 2) : mm(x);
  if (logo) { g.save(); rr(sx, mm(y), mm(s), mm(s), mm(s * 0.28)); g.clip(); g.drawImage(logo, sx, mm(y), mm(s), mm(s)); g.restore(); }
  g.fillText('저기요', sx + mm(s * 1.3), mm(y + s * 0.55));
}
/* 노란 꼬리표. 높이(mm) 반환 */
function drawTag(k, x, y, fs, center) {
  const { g, mm, rr } = k;
  g.font = `800 ${mm(fs)}px ${CF}`; g.textAlign = 'left';
  const tw = g.measureText(CARD_TXT.tag).width, w = tw + mm(fs * 1.6), h = mm(fs * 1.5), sx = center ? mm(x) - w / 2 : mm(x);
  rr(sx, mm(y), w, h, h / 2); g.fillStyle = '#F5C63B'; g.fill();
  g.fillStyle = '#1C211F'; g.fillText(CARD_TXT.tag, sx + mm(fs * 0.8), mm(y) + h / 2 + 1);
  return fs * 1.5;
}
/* ① 가로 105×58mm — L형 투명 카드 스탠드용 (아래쪽 6mm는 스탠드 턱에 가릴 수 있어 비워 둠) */
async function standCanvas(url) {
  await cardFonts(); const logo = await loadImg('icons/icon-512.png?v=2');
  const k = cardKit(105, 58), { g, mm } = k;
  g.fillStyle = '#1B6B4E'; g.fillRect(0, 0, k.c.width, mm(1.8));
  drawQR(k, url, 4.5, 5, 46.5);
  const tx = 56.5;
  drawBrand(k, logo, tx, 5.2, 6.4);
  drawTag(k, tx, 14.2, 2.45);
  g.textAlign = 'left'; g.fillStyle = '#1C211F'; g.font = `800 ${mm(4.9)}px ${CF}`;
  g.fillText(CARD_TXT.h1, mm(tx), mm(25.3)); g.fillText(CARD_TXT.h2, mm(tx), mm(31.6));
  g.fillStyle = '#1B6B4E'; g.font = `800 ${mm(3.3)}px ${CF}`;
  g.fillText('전화 없이 차주에게', mm(tx), mm(40.6)); g.fillText('바로 연락돼요', mm(tx), mm(45.4));
  return k.c;
}
/* ② 세로 55×85mm — 포토카드 케이스용 */
async function photoCanvas(url) {
  await cardFonts(); const logo = await loadImg('icons/icon-512.png?v=2');
  const k = cardKit(55, 85), { g, mm } = k;
  g.fillStyle = '#1B6B4E'; g.fillRect(0, 0, k.c.width, mm(1.8));
  drawBrand(k, logo, 27.5, 4.6, 6.2, true);
  drawTag(k, 27.5, 12.6, 2.35, true);
  drawQR(k, url, 4.5, 19.2, 46);
  g.textAlign = 'center'; g.fillStyle = '#1C211F'; g.font = `800 ${mm(4.3)}px ${CF}`;
  g.fillText(CARD_TXT.h1, mm(27.5), mm(69.6)); g.fillText(CARD_TXT.h2, mm(27.5), mm(75.1));
  g.fillStyle = '#1B6B4E'; g.font = `800 ${mm(2.85)}px ${CF}`;
  g.fillText(CARD_TXT.sub, mm(27.5), mm(80.6));
  return k.c;
}
/* 글 상자(안내문) — lines: [텍스트, 'b'|'t'|'s'] */
function noteCanvas(wmm, hmm, lines, boxed) {
  const k = cardKit(wmm, hmm), { g, mm, rr } = k;
  if (boxed) { rr(0, 0, k.c.width, k.c.height, mm(2.5)); g.fillStyle = '#F2F4F1'; g.fill(); }
  const pad = boxed ? 4 : 0, maxw = mm(wmm - pad * 2); let y = boxed ? 4 : 0;
  g.textAlign = 'left'; g.textBaseline = 'top';
  lines.forEach(([t, st]) => {
    const fs = st === 'b' ? 3.3 : st === 'h' ? 3.6 : 2.65, lh = fs * 1.45;
    g.font = `${st === 's' ? 500 : 800} ${mm(fs)}px ${CF}`; g.fillStyle = st === 's' ? '#4A524E' : st === 'h' ? '#1C211F' : '#1B6B4E';
    const bullet = st === 's' && t.startsWith('· '), body = bullet ? t.slice(2) : t, ind = bullet ? g.measureText('· ').width : 0;
    let line = '', first = true;
    const flush = () => { g.fillText((first && bullet ? '· ' : '') + line, mm(pad) + (first ? 0 : ind), mm(y)); y += lh; line = ''; first = false; };
    for (const ch of body) { if (g.measureText(line + ch).width > maxw - ind && line) { const sp = line.lastIndexOf(' '); if (sp > 0) { const rest = line.slice(sp + 1); line = line.slice(0, sp); flush(); line = rest; } else flush(); } line += ch; }
    if (line) flush();
    y += st === 's' ? 0.6 : 1.2;
  });
  return k.c;
}
async function stickerPDF(url, plate) {
  if (!window.jspdf) await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  await cardFonts();
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const put = (cv, x, y, w, h, alias) => doc.addImage(cv.toDataURL('image/png'), 'PNG', x, y, w, h, alias, 'FAST');
  /* 머리글 + 50mm 확인선 */
  put(noteCanvas(140, 22, [[`저기요 QR 카드 · ${plate}`, 'h'], ["A4 종이에 '실제 크기(100%)'로 컬러 인쇄 → 점선을 따라 자르기", 's'], ['두 가지 중 편한 방법으로, 차 밖에서 앞유리 너머로 보이게 두세요.', 'b'], ['(차량 번호를 통한 최초 인증이 있어요)', 's']]), 13, 9, 140, 22, 'head');
  put(noteCanvas(50, 5, [['아래 선이 50mm인지 확인', 's']]), 160, 9, 50, 5, 'chk');
  doc.setDrawColor(28, 33, 31); doc.setLineWidth(0.25);
  doc.line(147, 15.5, 197, 15.5); doc.line(147, 14, 147, 15.5); doc.line(197, 14, 197, 15.5);
  /* ① 가로형 */
  put(noteCanvas(184, 9, [['① 가로형 105×58mm · L형 투명 카드 스탠드용 (반 접어 두 겹)', 'h'], ['바깥 점선을 자르고 가운데 접는 선을 따라 뒤로 반 접은 뒤, 스탠드에 끼워 운전석 앞에 세워 주세요. 글자가 앞유리 쪽(밖)을 향하게.', 's']]), 13, 34, 184, 9, 'l1');
  const stand = await standCanvas(url), photo = await photoCanvas(url);
  const dash = () => { doc.setDrawColor(150, 160, 155); doc.setLineWidth(0.2); doc.setLineDashPattern([1.2, 0.8], 0); };
  const card = (cv, alias, x, y, w, h) => { put(cv, x, y, w, h, alias); dash(); doc.rect(x, y, w, h); doc.setLineDashPattern([], 0); };
  /* 위 칸 = 접히는 뒷면(빈칸), 아래 칸 = 앞면. 접힌 쪽이 위라 스탠드 턱에 두 겹이 함께 끼워짐 */
  put(noteCanvas(105, 6, [['↓ 가운데 접는 선을 따라 뒤로 접어 주세요 (이 칸은 뒷면)', 's']]), 30, 71, 105, 6, 'back');
  put(stand, 13, 103, 105, 58, 'stand');
  dash(); doc.rect(13, 45, 105, 116); doc.setLineDashPattern([], 0);
  doc.setDrawColor(27, 107, 78); doc.setLineWidth(0.3); doc.setLineDashPattern([4, 1.2, 0.6, 1.2], 0); doc.line(13, 103, 118, 103); doc.setLineDashPattern([], 0);
  put(noteCanvas(14, 5, [['접는 선', 'b']]), 119.5, 100.6, 14, 5, 'fold');
  put(noteCanvas(64, 40, [['놓는 위치 · 주의', 'h'], ['· 밖에서 앞유리 너머로 QR이 보이는 곳', 's'], ['· 와이퍼·블랙박스·햇빛가리개에 가리지 않게', 's'], ['· 여름 대시보드는 아주 뜨거워요. 휘거나 색이 바래면 다시 인쇄해 주세요', 's'], ['다 두었으면 차 밖에서 폰으로 한 번 찍어 보세요', 'b']], true), 133, 45, 64, 40, 'n1');
  /* ② 세로형 */
  put(noteCanvas(184, 9, [['② 세로형 55×85mm · 포토카드 케이스용', 'h'], ['일반 포토카드(55×85mm) 케이스에 넣고, 케이스 뒷면 가장자리에 양면테이프를 붙여 고정해 주세요.', 's']]), 13, 172, 184, 9, 'l2');
  card(photo, 'photo', 13, 183, 55, 85); card(photo, 'photo', 73, 183, 55, 85);
  put(noteCanvas(64, 35, [['인쇄 팁', 'h'], ['· 컬러로, 실제 크기(100%)로 인쇄', 's'], ['· 일반 A4 종이도 괜찮아요. 가로형은 반 접어 두 겹으로 써요', 's'], ['· 레이저 프린터 인쇄가 햇빛에 덜 바래요', 's'], ['· 반짝이는(유광) 종이보다 무광이 QR이 잘 찍혀요', 's']], true), 133, 183, 64, 35, 'n2');
  return doc.output('blob');
}

/* ---------- 폰에만 두는 사진 (주차기록) ---------- */
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('jg-local', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('photos', mode), st = t.objectStore('photos'), q = fn(st);
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
  }));
  return {
    put: (k, blob) => run('readwrite', st => st.put(blob, k)),
    get: k => run('readonly', st => st.get(k)),
    del: k => run('readwrite', st => st.delete(k)),
    clear: () => run('readwrite', st => st.clear())
  };
})();

/* ---------- 사진 ---------- */
function resizeImage(file, max = 1600, q = 0.85) {
  return new Promise(res => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const sc = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => res(b), 'image/jpeg', q);
    };
    im.onerror = () => { URL.revokeObjectURL(url); res(null); };
    im.src = url;
  });
}
async function uploadPhoto(blob, uid) {
  const path = `${uid}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}
async function photoUrls(paths) {
  if (!paths?.length) return [];
  const { data, error } = await sb.storage.from('photos').createSignedUrls(paths, 3600);
  if (error || !data) return [];
  return data.map(d => d.signedUrl);
}
async function fetchBlobs(urls) {
  const out = [];
  for (const u of urls) { try { const r = await fetch(u); if (r.ok) out.push(await r.blob()); } catch (e) { } }
  return out;
}

/* ---------- 폰에 저장 (모바일은 공유 창 → '이미지 저장', PC는 내려받기) ---------- */
async function saveFiles(files) {
  if (isMobile && navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'aborted'; }
  }
  for (const f of files) {
    const u = URL.createObjectURL(f), a = document.createElement('a');
    a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000); await sleep(350);
  }
  return 'downloaded';
}
const stamp = d => { d = new Date(d); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`; };
async function savePhotos(r, urls) {
  const blobs = await fetchBlobs(urls);
  if (!blobs.length) { toast('사진을 불러오지 못했어요'); return; }
  const files = blobs.map((b, i) => new File([b], `저기요_사고사진_${stamp(r.created_at)}_${i + 1}.jpg`, { type: b.type || 'image/jpeg' }));
  const res = await saveFiles(files);
  if (res === 'downloaded') toast(`사진 ${files.length}장을 저장했어요`);
}

/* ---------- 메시지 목록 ---------- */
const nameOf = (sender, r) => sender === 'o' ? '차주' : sender === 'r' ? (r.kind === 'acc' ? '신고자' : '요청자') : '기록';
function msgHTML(r, msgs, side, photoSrcs) {
  const a = r.acc || {}, pics = (photoSrcs || []).length ? '<br>' + photoSrcs.map(p => `<img src="${p}" alt="">`).join('') : '';
  let html;
  if (r.kind === 'acc') html = `사고 알림: ${WHO[r.sub || a.who] || ''}<br>${esc(a.name)}${a.plate ? ' ' + esc(a.plate) : ''} ${esc(a.phone)}${a.desc ? '<br>' + esc(a.desc) : ''}`;
  else if (r.kind === 'bb') html = `블랙박스 영상 요청<br>${esc(a.when || '')}, ${esc(a.what || '')}${a.where ? '<br>장소: ' + esc(a.where) : ''}<br>연락처: ${esc(a.name || '')} ${esc(a.phone || '')}`;
  else if (r.kind === 'etc') html = esc(ETC[r.sub]?.t || '');
  else html = `${esc(REASONS[r.reason] || '')}${r.loc ? '<br>' + esc(locText(r.loc)) : ''}${r.msg ? '<br>' + esc(r.msg) : ''}`;
  const items = [{ sender: 'r', at: r.created_at, html: html + pics }];
  if (r.replied_at && REP(r.reply)) items.push({ sender: 'o', at: r.replied_at, text: REP(r.reply).t });
  msgs.forEach(m => items.push({ sender: m.sender, at: m.created_at, text: m.text }));
  if (r.status === 'done' && r.done_at) items.push({ sender: 'sys', at: r.done_at, text: `해결 완료${r.resolved_by === 'auto' ? ' (자동 완료)' : r.resolved_by === 'r' ? ' (요청자 확인)' : ''}` });
  if (r.status === 'cancelled') items.push({ sender: 'sys', at: Date.now(), text: '요청이 취소됐어요' });
  items.sort((a, b) => new Date(a.at) - new Date(b.at));
  return items.map(m => {
    if (m.sender === 'sys') return `<div class="m sys">${esc(m.text)}</div>`;
    return `<div class="m ${m.sender === side ? 'me' : 'them'}">${m.html || esc(m.text)}<span class="tm">${hhmm(m.at)}</span></div>`;
  }).join('');
}

/* ---------- 기록 내보내기 ---------- */
function recordRows(r, plate) {
  const rows = [['구분', KIND_LABEL[r.kind] || '-'], ['차량', plate || r.car_label || '-'], ['요청 시각', ymdhm(r.created_at)]];
  const a = r.acc || {};
  if (r.kind === 'acc') rows.push(['알린 사람', WHO_LONG[r.sub || a.who] || '-'], ['이름', a.name || '-'], ['차량번호', a.plate || '-'], ['전화번호', a.phone || '-'], ['사고 내용', a.desc || '-'], ['사진', `${(r.photos || []).length}장`]);
  else if (r.kind === 'bb') rows.push(['언제', a.when || '-'], ['무슨 일', a.what || '-'], ['장소', a.where || '-'], ['요청자 연락처', `${a.name || ''} ${a.phone || ''}`.trim() || '-']);
  else if (r.kind === 'etc') rows.push(['내용', ETC[r.sub]?.t || '-']);
  else {
    rows.push(['사유', `${REASONS[r.reason] || '-'}${r.msg ? ' · ' + r.msg : ''}`]);
    rows.push(['주차위치', r.loc ? locText(r.loc) : '(자동 삭제됨)']);
  }
  const rp = REP(r.reply);
  rows.push(['차주 첫 응답', r.replied_at ? `${hhmm(r.replied_at)} (${secs(new Date(r.replied_at) - new Date(r.created_at))} 만에)${rp ? ' · ' + rp.t : ''}` : '없음']);
  if (r.feedback) rows.push(['요청자 피드백', FEEDBACK[r.feedback] || r.feedback]);
  rows.push(['처리 결과', r.status === 'done' ? `완료 (${hhmm(r.done_at)}${r.resolved_by === 'auto' ? ', 자동 완료' : r.resolved_by === 'r' ? ', 요청자 확인' : ''})` : STATUS[r.status] || r.status]);
  return rows;
}
function chatLines(r, msgs) {
  return msgs.map(m => `[${hhmm(m.created_at)}] ${nameOf(m.sender, r)}: ${m.text}`);
}
function recordText(r, msgs, plate) {
  const rows = recordRows(r, plate).map(([k, v]) => `${k}: ${v}`).join('\n');
  const chat = chatLines(r, msgs);
  return `[저기요 ${r.kind === 'acc' ? '사고 기록' : '주차 이동 요청 기록'}]\n${rows}${chat.length ? '\n\n[대화 기록]\n' + chat.join('\n') : ''}\n\n기록 번호 ${r.id.slice(0, 8)} · 저기요 시험판에서 내보냄 ${ymdhm(Date.now())}`;
}
async function recordPNG(r, msgs, plate, photoBlobs) {
  const W = 1000, P = 56, F = 'Pretendard, "Malgun Gothic", sans-serif';
  const imgs = [];
  for (const b of photoBlobs || []) { try { imgs.push(await createImageBitmap(b)); } catch (e) { } }
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const rows = recordRows(r, plate), chat = chatLines(r, msgs);
  const wrap = (text, font, maxW) => {
    g.font = font; const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const ch of para) { const t = line + ch; if (g.measureText(t).width > maxW && line) { out.push(line); line = ch; } else line = t; }
      out.push(line);
    }
    return out;
  };
  const draw = dry => {
    let y = P; g.textBaseline = 'top';
    const T = (txt, font, color, x, yy) => { if (!dry) { g.font = font; g.fillStyle = color; g.fillText(txt, x, yy); } };
    if (!dry) { g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.fillStyle = r.kind === 'acc' ? '#D43A2F' : '#1B6B4E'; g.fillRect(0, 0, W, 14); }
    T(r.kind === 'acc' ? '저기요 사고 기록' : '저기요 주차 이동 요청 기록', `800 40px ${F}`, '#16181d', P, y + 10); y += 74;
    T(`기록 번호 ${r.id.slice(0, 8)} · ${ymdhm(r.created_at)}`, `500 22px ${F}`, '#6b7280', P, y); y += 48;
    const labW = 200, valW = W - 2 * P - labW - 32;
    for (const [k, v] of rows) {
      const ls = wrap(v, `600 26px ${F}`, valW), h = ls.length * 36 + 22;
      if (!dry) { g.fillStyle = '#f3f4f6'; g.fillRect(P, y, labW, h); g.strokeStyle = '#e5e7eb'; g.lineWidth = 2; g.strokeRect(P, y, W - 2 * P, h); }
      T(k, `700 24px ${F}`, '#6b7280', P + 16, y + 13);
      ls.forEach((l, i) => T(l, `600 26px ${F}`, '#16181d', P + labW + 16, y + 12 + i * 36));
      y += h;
    }
    y += 36;
    if (chat.length) {
      T('대화 기록', `800 30px ${F}`, '#16181d', P, y); y += 50;
      for (const line of chat) { wrap(line, `500 24px ${F}`, W - 2 * P).forEach(l => { T(l, `500 24px ${F}`, '#333', P, y); y += 34; }); y += 6; }
      y += 24;
    }
    if (imgs.length) {
      T(`사진 ${imgs.length}장`, `800 30px ${F}`, '#16181d', P, y); y += 50;
      const gap = 16, cols = imgs.length > 1 ? 2 : 1, cw = (W - 2 * P - gap * (cols - 1)) / cols;
      for (let i = 0; i < imgs.length; i += cols) {
        let rowH = 0;
        for (let j = 0; j < cols && i + j < imgs.length; j++) {
          const im = imgs[i + j], h = cw * im.height / im.width;
          if (!dry) g.drawImage(im, P + j * (cw + gap), y, cw, h);
          rowH = Math.max(rowH, h);
        }
        y += rowH + gap;
      }
      y += 10;
    }
    T(`저기요 시험판에서 내보냄 · ${ymdhm(Date.now())}`, `500 20px ${F}`, '#9ca3af', P, y); y += 40;
    return y;
  };
  c.width = W; c.height = 6000; const H = draw(true);
  c.height = Math.ceil(H + P / 2); draw(false);
  return await new Promise(res => c.toBlob(res, 'image/png'));
}

/* ---------- 기록 목록·상세 (두 화면 공통) ---------- */
function recordListHTML(list) {
  if (!list.length) return '<p class="lead">아직 기록이 없어요</p>';
  return `<div class="list">${list.map(r => `<button class="li" data-act="rec" data-id="${r.id}">
    <span class="kd ${r.kind}${r.level === 'urgent' ? ' urgent' : ''}"></span>
    <span class="tx"><span class="t">${esc(headOf(r))}</span><span class="s">${ymdhm(r.created_at)}${r.car_label ? ' ' + esc(r.car_label) : ''}</span></span>
    <span class="st ${r.status}">${STATUS[r.status] || ''}</span></button>`).join('')}</div>`;
}
function recordDetailHTML(r, msgs, side, plate, urls) {
  const kept = side === 'o' ? r.keep_o : r.keep_r;
  return `
    <div class="keepbar">${kept ? '보관 중 · 자동 삭제되지 않아요' : '끝난 뒤 30일이 지나면 자동 삭제돼요' + (r.kind === 'move' ? ' (주차위치·사진은 하루 뒤)' : '')}
      <button class="linkbtn" data-act="keep">${kept ? '보관 해제' : '보관하기'}</button></div>
    <div class="info">${recordRows(r, plate).map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    ${urls.length ? `<div class="thumbs">${urls.map((u, i) => `<img src="${u}" data-act="photo" data-i="${i}" alt="사고 사진 ${i + 1}">`).join('')}</div>
      <button class="btn soft sm" data-act="save-photos">사고 사진 ${urls.length}장 저장</button>` : ''}
    <div class="h">대화 기록</div>
    <div class="msgs static">${msgHTML(r, msgs, side, [])}</div>
    <button class="btn primary" data-act="export-png">기록을 이미지로 저장</button>
    <button class="btn ghost" data-act="export-text">기록 텍스트 복사</button>`;
}
async function exportPNG(r, msgs, plate, urls) {
  toast('기록 이미지를 만들고 있어요…', 1500);
  const blobs = await fetchBlobs(urls);
  const png = await recordPNG(r, msgs, plate, blobs);
  const res = await saveFiles([new File([png], `저기요_${r.kind === 'acc' ? '사고기록' : '이동요청기록'}_${stamp(r.created_at)}.png`, { type: 'image/png' })]);
  if (res === 'downloaded') toast('기록 이미지를 저장했어요');
}
async function exportText(r, msgs, plate) {
  const t = recordText(r, msgs, plate);
  try { await navigator.clipboard.writeText(t); toast('기록을 복사했어요. 메모·메신저에 붙여 넣으세요'); }
  catch (e) { prompt('아래 내용을 길게 눌러 복사하세요', t); }
}
const photoOvHTML = (urls, i) => `<div class="photo-ov" data-act="close-photo"><img src="${urls[i]}" alt="사진 크게 보기"><p>사진 ${i + 1}/${urls.length} · 눌러서 닫기</p></div>`;

/* ---------- 채팅 화면 (고르는 문구 위주, 직접 입력은 필요할 때만) ---------- */
function chatOvHTML(title, sub, phrases, showInput) {
  return `<div class="ov"><div class="ov-h"><button class="back" data-act="close-ov" aria-label="닫기">‹</button>
      <div><b>${title}</b><div class="muted">${sub}</div></div></div>
    <div class="msgs" id="chat-msgs"></div>
    <div class="qgrid">${phrases.map(t => `<button data-act="quick" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    ${showInput
      ? `<div class="inputbar"><input id="chat-in" maxlength="200" placeholder="직접 입력" autocomplete="off" enterkeyhint="send"><button data-act="send-msg">전송</button></div>`
      : `<div class="freetoggle"><button class="linkbtn" data-act="free-input">직접 입력하기</button></div>`}
  </div>`;
}
const telBtns = tel => tel ? `<div class="telrow">
    ${tel === '119' || tel === 'both' ? '<a class="telbtn t119" href="tel:119">119 신고</a>' : ''}
    ${tel === '112' || tel === 'both' ? '<a class="telbtn t112" href="tel:112">112 신고</a>' : ''}</div>` : '';
/* '○시' 같은 시각이 아직 지나지 않았는지 (설정 시각 이후 처음 오는 그 시각 + 여유 분) */
function timeValid(t, setAt, graceMin) {
  if (!t || !setAt) return false;
  const base = new Date(setAt), [h, m] = t.split(':').map(Number), d = new Date(base);
  d.setHours(h, m, 0, 0); if (d < base) d.setDate(d.getDate() + 1);
  return Date.now() < d.getTime() + (graceMin || 0) * 60000;
}
