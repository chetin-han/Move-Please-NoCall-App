/* 저기요 차주 앱: 문의·요청 + 번호 도용 신고(실물 인증 사진)
   owner.js 다음에 불러옴 (owner.js 의 ov·me·car·render·renderOv 등을 함께 씀) */

const INQ_KINDS = [
  { k: 'bug', t: '고장 신고', ph: '어떤 화면에서 무엇을 눌렀을 때 어떻게 됐는지 적어 주세요' },
  { k: 'improve', t: '개선 요청', ph: '불편한 점이나 있었으면 하는 기능을 적어 주세요' },
  { k: 'plate', t: '번호 도용 신고', ph: '' },
  { k: 'etc', t: '기타 문의', ph: '궁금한 점을 적어 주세요' }
];
const INQ_LABEL = Object.fromEntries(INQ_KINDS.map(x => [x.k, x.t]));
const INQ_ST = { open: '접수', doing: '처리 중', done: '완료' };
const CLAIM_ST = {
  need_photo: '사진 제출 대기', wait_owner: '현재 등록자 인증 대기', review: '관리자 확인 중',
  released: '기존 등록 해제', rejected: '기존 등록 유지', shared: '함께 쓰는 차량으로 확인', expired: '기한 지나 종료', cancelled: '취소'
};
const POSE_EMOJI = { 가위: '✌️', 바위: '✊', 보: '🖐️' };

let inq = null, inqs = null, clm = null, myClaims = [], boardBack = null;

const freshInq = (kind, plate) => ({ kind: kind || 'bug', plate: plate || '', body: '', contact: me?.email || '', info: (kind || 'bug') === 'bug', files: [], saving: false });
const SHOT_MAX = 3;
const dropShots = f => { (f?.files || []).forEach(x => URL.revokeObjectURL(x.preview)); if (f) f.files = []; };
function appInfo() {
  const v = (() => { try { return localStorage.getItem('jg-av') || ''; } catch (e) { return ''; } })();
  return `${isNativeApp() ? '안드로이드 앱 ' + (v || '2.0') : isStandalone ? '홈 화면 앱' : '브라우저'} · ${navigator.userAgent.slice(0, 200)}`;
}
const leftText = t => {
  const ms = new Date(t) - Date.now(); if (ms <= 0) return '기한이 지났어요';
  const h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60e3);
  return (h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : h ? `${h}시간 ${m}분` : `${m}분`) + ' 남았어요';
};
const dateText = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const boardErr = e => {
  const m = String(e?.message || e || '');
  if (m.includes('claim_open')) return '이 차량번호는 이미 다른 신고를 처리하고 있어요. 결과가 나온 뒤 다시 신고해 주세요.';
  if (m.includes('no_car')) return '아직 등록되지 않은 번호예요. 바로 차량 등록을 하실 수 있어요.';
  if (m.includes('already_member')) return '이미 내가 함께 쓰고 있는 차량이에요.';
  if (m.includes('too_many')) return '하루에 보낼 수 있는 문의·신고 수를 넘었어요. 내일 다시 해 주세요.';
  if (m.includes('claim_expired')) return '인증 기한이 지났어요.';
  if (m.includes('not_your_turn')) return '지금은 사진을 올릴 차례가 아니에요.';
  if (m.includes('bad_plate')) return '차량번호를 확인해 주세요 (예: 12가3456)';
  if (m.includes('login_required')) return '구글 계정으로 로그인한 뒤 이용해 주세요.';
  if (m.includes('bad_file')) return '스크린샷을 올리지 못했어요. 다시 골라 주세요.';
  if (/exceeded|too large|payload/i.test(m)) return '스크린샷 용량이 너무 커요. 다른 사진으로 골라 주세요.';
  return m;
};
const boardKey = () => JSON.stringify([ov, inq && { ...inq, body: inq.body.length, contact: '', files: inq.files.map(x => x.preview) }, inqs && inqs.items?.length, inqs?.loading, clm && { ...clm, blob: !!clm.blob, note: '' }]);

/* ---------- 데이터 ---------- */
async function loadMyClaims() {
  if (!me) return;
  const { data } = await sb.rpc('my_claims'); myClaims = data || [];
}
const pendingForMe = () => myClaims.filter(c => !c.done && ((c.role === 'registrant' && c.status === 'wait_owner') || (c.role === 'claimant' && c.status === 'need_photo')));
async function openInqs() {
  inqs = { items: inqs?.items || [], loading: true }; ov = 'inqs'; renderOv(true);
  const [{ data }] = await Promise.all([sb.from('inquiries').select('*').eq('uid', me.id).order('created_at', { ascending: false }).limit(50), loadMyClaims()]);
  const paths = (data || []).flatMap(q => q.files || []), urls = {};
  if (paths.length) { const { data: su } = await sb.storage.from('inquiry-files').createSignedUrls(paths, 3600); (su || []).forEach(x => { if (x.signedUrl) urls[x.path] = x.signedUrl; }); }
  inqs = { items: data || [], urls, loading: false }; if (ov === 'inqs') renderOv(true);
}
function openClaim(id) {
  const c = myClaims.find(x => x.id === +id); if (!c) { toast('신고 정보를 찾지 못했어요'); return; }
  clm = { id: c.id, role: c.role, plate: c.plate, pose: c.pose, deadline: c.deadline, status: c.status, done: c.done, note: '', blob: null, preview: '', saving: false, result: c.decision_note };
  ov = 'claim'; renderOv(true);
}
function openBoard(next, from) { boardBack = from === undefined ? (ov === 'inq' || ov === 'inqs' || ov === 'claim' ? boardBack : ov) : from; next(); }
function closeBoard() { dropShots(inq); const b = boardBack; boardBack = null; ov = b && b !== 'inq' && b !== 'inqs' && b !== 'claim' ? b : null; if (clm?.preview) URL.revokeObjectURL(clm.preview); clm = null; renderOv(true); }

/* ---------- 화면 ---------- */
function inqOv() {
  const f = inq, plate = f.kind === 'plate', ph = INQ_KINDS.find(x => x.k === f.kind)?.ph || '';
  const ok = plate ? plateOK(f.plate) : f.body.trim().length >= 2;
  return `<div class="ov"><div class="ov-h"><button class="back" data-act="bd-close" aria-label="닫기">‹</button><div><b>문의·요청하기</b><div class="muted">관리자가 확인한 뒤 '내 문의 내역'으로 답해 드려요</div></div></div>
    <div class="ov-body">
      <div class="h" style="margin-top:4px">종류</div>
      <div class="chips c2">${INQ_KINDS.map(x => `<button class="chip${f.kind === x.k ? ' on' : ''}" data-act="bd-kind" data-k="${x.k}">${x.t}</button>`).join('')}</div>
      ${plate ? `
      <div class="tipbox"><b>내 차량번호를 다른 사람이 등록했나요?</b><br>
        ① 신고 후 <b>1일 안에</b>, 차량 앞에서 번호판이 보이게 <b>왼손으로 앱이 정한 손 모양</b>을 함께 찍어 올려요.<br>
        ② 현재 등록하신 분께도 <b>3일 안에</b> 같은 인증을 요청해요. 서로의 정보와 사진은 공개되지 않아요.<br>
        ③ 관리자가 두 사진을 비교해 결과를 알려 드려요. 사진은 판정이 끝나면 바로 지워져요.</div>
      <div class="h">차량번호</div>
      <input class="fi" id="bd-plate" maxlength="12" placeholder="예: 12가3456" value="${esc(f.plate)}" autocomplete="off">
      <div class="h">신고 사유 <span class="opt-tag">선택</span></div>
      <textarea id="bd-body" maxlength="500" style="height:84px" placeholder="예: 지난달 산 중고차인데 이전 차주가 등록해 둔 것 같아요">${esc(f.body)}</textarea>`
      : `
      <div class="h">내용</div>
      <textarea id="bd-body" maxlength="2000" style="height:150px" placeholder="${esc(ph)}">${esc(f.body)}</textarea>
      ${f.kind === 'bug' ? `<label class="agree" style="margin-top:12px"><input type="checkbox" id="bd-info"${f.info ? ' checked' : ''}> <span>휴대폰·앱 종류 함께 보내기 <span class="muted">(원인 찾기에만 써요)</span></span></label>` : ''}
      <div class="h">스크린샷 <span class="opt-tag">선택 · 최대 ${SHOT_MAX}장</span></div>
      <div class="photos" style="margin-top:6px">${f.files.map((x, i) => `<div class="ph"><img src="${x.preview}" alt="스크린샷 ${i + 1}"><button class="x" data-act="bd-rmshot" data-k="${i}" aria-label="스크린샷 빼기">✕</button></div>`).join('')}
        ${f.files.length < SHOT_MAX ? `<label class="ph add">스크린샷<br>추가<input type="file" id="bd-shot" accept="image/*" multiple hidden></label>` : ''}</div>
      <p class="muted" style="margin-top:6px;font-size:12px;line-height:1.5">전화번호·주소 같은 개인정보가 보이면 가린 뒤 올려 주세요.</p>`}
      <div class="h">답변 받을 이메일 <span class="opt-tag">선택</span></div>
      <input class="fi" id="bd-contact" type="email" maxlength="120" placeholder="비워 두면 앱의 '내 문의 내역'으로만 답해요" value="${esc(f.contact)}" autocomplete="email">
      <p class="muted" style="margin-top:10px;line-height:1.5;font-size:12px">문의 내용은 처리 후 1년 동안 보관한 뒤 삭제해요. <button class="linkbtn" data-act="doc" data-k="privacy.html">개인정보처리방침</button></p>
    </div>
    <div class="ov-foot"><button class="btn primary" id="bd-send" data-act="bd-send"${ok && !f.saving ? '' : ' disabled'}>${f.saving ? '보내는 중…' : plate ? '신고하고 인증 사진 찍기' : '보내기'}</button></div></div>`;
}

function inqsOv() {
  const pend = pendingForMe(), list = inqs?.items || [];
  const claimRow = c => `<div class="bdcard act"><div class="bdtop"><span class="tag warn">${c.role === 'registrant' ? '확인 요청' : '사진 필요'}</span><span class="muted">${leftText(c.deadline)}</span></div>
      <b>${esc(c.plate)}</b><p>${c.role === 'registrant' ? '이 차량의 차주라는 신고가 들어왔어요. 인증 사진을 올려 주세요.' : '번호 도용 신고의 인증 사진을 올려 주세요.'}</p>
      <button class="btn primary sm" data-act="bd-claim" data-k="${c.id}">인증 사진 올리기</button></div>`;
  const claimOf = q => q.claim_id ? myClaims.find(c => c.id === q.claim_id && c.role === 'claimant') : null;
  const row = q => {
    const c = claimOf(q);
    return `<div class="bdcard"><div class="bdtop"><span class="tag">${INQ_LABEL[q.kind] || '문의'}</span><span class="st ${q.status}">${c && q.status !== 'done' ? CLAIM_ST[c.status] : INQ_ST[q.status]}</span><span class="muted" style="margin-left:auto">${dateText(q.created_at)}</span></div>
      ${q.plate ? `<b>${esc(q.plate)}</b>` : ''}<p>${esc(q.body)}</p>
      ${(q.files || []).length ? `<div class="photos" style="margin-top:8px">${q.files.map((p, i) => inqs.urls?.[p] ? `<a class="ph" href="${inqs.urls[p]}" target="_blank" rel="noopener"><img src="${inqs.urls[p]}" alt="스크린샷 ${i + 1}"></a>` : '<div class="ph"></div>').join('')}</div>` : ''}
      ${q.reply ? `<div class="bdreply"><span>관리자 답변 · ${dateText(q.replied_at || q.updated_at)}</span>${esc(q.reply).replace(/\n/g, '<br>')}</div>` : ''}</div>`;
  };
  const regDone = myClaims.filter(c => c.role === 'registrant' && (c.done || !['wait_owner'].includes(c.status)));
  return `<div class="ov"><div class="ov-h"><button class="back" data-act="bd-close" aria-label="닫기">‹</button><div><b>내 문의 내역</b><div class="muted">답변이 오면 알림으로 알려 드려요</div></div></div>
    <div class="ov-body">
      ${pend.length ? `<div class="h" style="margin-top:4px">지금 할 일</div>${pend.map(claimRow).join('')}` : ''}
      ${regDone.length ? `<div class="h">받은 차량번호 확인 요청</div>${regDone.map(c => `<div class="bdcard"><div class="bdtop"><span class="tag">확인 요청</span><span class="st">${CLAIM_ST[c.status]}</span><span class="muted" style="margin-left:auto">${dateText(c.created_at)}</span></div><b>${esc(c.plate)}</b>${c.decision_note ? `<div class="bdreply"><span>관리자 메모</span>${esc(c.decision_note)}</div>` : ''}</div>`).join('')}` : ''}
      <div class="h"${pend.length || regDone.length ? '' : ' style="margin-top:4px"'}>보낸 문의</div>
      ${inqs?.loading && !list.length ? '<p class="muted">불러오는 중…</p>' : list.length ? list.map(row).join('') : '<p class="lead" style="margin-top:0">아직 보낸 문의가 없어요</p>'}
    </div>
    <div class="ov-foot"><button class="btn primary" data-act="bd-new">새 문의·요청하기</button></div></div>`;
}

function claimOv() {
  const c = clm, reg = c.role === 'registrant', em = POSE_EMOJI[c.pose] || '';
  const open = !c.done && ((reg && c.status === 'wait_owner') || (!reg && c.status === 'need_photo')) && new Date(c.deadline) > Date.now();
  return `<div class="ov"><div class="ov-h"><button class="back" data-act="bd-close" aria-label="닫기">‹</button><div><b>${reg ? '차량번호 확인 요청' : '번호 도용 신고 · 인증 사진'}</b><div class="muted">${esc(c.plate)}</div></div></div>
    <div class="ov-body">
      ${reg ? `<div class="tipbox" style="margin-top:4px">다른 분이 <b>${esc(c.plate)}</b>의 차주라고 신고했어요. <b>${dateText(c.deadline)}까지</b> 인증하지 않으면 관리자가 신고 내용만으로 판단할 수 있어요.<br><span class="muted">신고한 분의 정보와 사진은 공개되지 않고, 내 사진도 상대에게 보이지 않아요.</span></div>` : ''}
      ${open ? `
      <div class="pose"><div class="em">${em}</div><div><span>왼손으로</span><b>${esc(c.pose)}</b></div></div>
      <p class="muted center" style="margin-top:6px">${leftText(c.deadline)} · ${dateText(c.deadline)}까지</p>
      <ol class="steps" style="margin-top:12px">
        <li>차량 <b>앞쪽</b>에서 번호판 전체가 보이게 서요</li>
        <li><b>왼손</b>으로 <b>${esc(c.pose)} ${em}</b> 모양을 만들어 번호판 옆에 함께 담아요</li>
        <li>얼굴, 다른 사람, 다른 차 번호판은 찍히지 않게 해 주세요</li>
      </ol>
      <div class="photos" style="margin-top:12px">${c.preview ? `<div class="ph wide"><img src="${c.preview}" alt="인증 사진"><button class="x" data-act="bd-rmphoto" aria-label="사진 빼기">✕</button></div>`
        : '<label class="ph add wide">인증 사진<br>찍기<input type="file" id="bd-file" accept="image/*" capture="environment" hidden></label>'}</div>
      <div class="h">${reg ? '추가 설명 (필요할 때만)' : '추가 사유 (선택)'}</div>
      <textarea id="bd-note" maxlength="500" placeholder="${reg ? '예: 제 명의 차량이고 매일 운행하고 있어요' : '예: 11월에 구입한 중고차예요'}">${esc(c.note)}</textarea>
      ${!reg ? '<button class="linkbtn" style="margin-top:14px;align-self:flex-start" data-act="bd-cancel">신고 취소하기</button>' : ''}`
      : `<div class="okline" style="margin-top:8px">${c.done ? '인증 사진을 올렸어요. 관리자가 확인한 뒤 결과를 알려 드려요.' : CLAIM_ST[c.status] || ''}</div>
         ${c.result ? `<div class="bdreply"><span>관리자 메모</span>${esc(c.result)}</div>` : ''}`}
    </div>
    ${open ? `<div class="ov-foot"><button class="btn primary" data-act="bd-submit"${c.blob && !c.saving ? '' : ' disabled'}>${c.saving ? '올리는 중…' : '인증 사진 제출하기'}</button></div>` : ''}</div>`;
}

/* 홈 화면 안내: 내가 해야 할 인증이 있으면 */
function claimHint() {
  const p = pendingForMe()[0]; if (!p) return '';
  return `<div class="warnbox">${p.role === 'registrant' ? `<b>${esc(p.plate)} 차량번호 확인 요청이 왔어요.</b> ${leftText(p.deadline)}` : `<b>번호 도용 신고의 인증 사진</b>을 올려 주세요. ${leftText(p.deadline)}`}
    <br><button class="btn soft sm" style="margin-top:8px" data-act="bd-claim" data-k="${p.id}">인증 사진 올리기</button></div>`;
}

/* ---------- 동작 ---------- */
async function sendInq() {
  const f = inq; if (f.saving) return;
  f.saving = true; renderOv(true);
  try {
    if (f.kind === 'plate') {
      const { data, error } = await sb.rpc('start_plate_claim', { p_plate: fmtPlate(f.plate), p_text: f.body.trim(), p_contact: f.contact.trim() });
      if (error) throw error;
      const r = data?.[0]; await loadMyClaims();
      inq = null;
      clm = { id: r.claim_id, role: 'claimant', plate: fmtPlate(f.plate), pose: r.pose, deadline: r.deadline, status: 'need_photo', done: false, note: '', blob: null, preview: '', saving: false };
      ov = 'claim'; renderOv(true); toast('신고를 접수했어요. 1일 안에 인증 사진을 올려 주세요', 3500);
      return;
    }
    const files = [];
    for (const x of f.files) {
      const path = `${me.id}/${crypto.randomUUID()}.jpg`;
      const { error: ue } = await sb.storage.from('inquiry-files').upload(path, x.blob, { contentType: 'image/jpeg' });
      if (ue) throw ue;
      files.push(path);
    }
    const { data, error } = await sb.from('inquiries').insert({ kind: f.kind, body: f.body.trim(), contact: f.contact.trim() || null, app_info: f.kind === 'bug' && f.info ? appInfo() : null, files }).select('id').single();
    if (error) throw error;
    notify('inquiry', null, { inquiry_id: data.id });
    dropShots(f); inq = null; toast('문의를 보냈어요. 답변은 내 문의 내역에서 볼 수 있어요', 3500); await openInqs();
  } catch (e) { f.saving = false; renderOv(true); toast('보내지 못했어요: ' + boardErr(e), 4500); }
}
async function submitClaim() {
  const c = clm; if (!c?.blob || c.saving) return;
  c.saving = true; renderOv(true);
  try {
    const path = `${me.id}/${crypto.randomUUID()}.jpg`;
    const { error: ue } = await sb.storage.from('claims').upload(path, c.blob, { contentType: 'image/jpeg' });
    if (ue) throw ue;
    const { error } = await sb.rpc('submit_claim_photo', { p_claim: c.id, p_photo: path, p_note: c.note.trim() });
    if (error) throw error;
    notify('claim-photo', null, { claim_id: c.id });
    await loadMyClaims();
    toast(c.role === 'registrant' ? '인증 사진을 올렸어요. 결과가 나오면 알려 드려요' : '인증 사진을 올렸어요. 현재 등록자에게 인증을 요청했어요', 4000);
    if (c.preview) URL.revokeObjectURL(c.preview);
    clm = null; await openInqs(); render(true);
  } catch (e) { c.saving = false; renderOv(true); toast('올리지 못했어요: ' + boardErr(e), 4500); }
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act^="bd-"]'); if (!b) return;
  const k = b.dataset.k;
  switch (b.dataset.act) {
    case 'bd-new': openBoard(() => { inq = freshInq(); ov = 'inq'; renderOv(true); }); break;
    case 'bd-list': openBoard(() => openInqs()); break;
    case 'bd-claim': openBoard(async () => { await loadMyClaims(); openClaim(k); }); break;
    case 'bd-from-plate': openBoard(() => { inq = freshInq('plate', fmtPlate(vf?.plate || '')); ov = 'inq'; renderOv(true); }, ov); break;
    case 'bd-close': closeBoard(); break;
    case 'bd-kind': inq.kind = k; if (k === 'bug') inq.info = true; renderOv(true); break;
    case 'bd-send': await sendInq(); break;
    case 'bd-rmshot': { const x = inq.files.splice(+k, 1)[0]; if (x) URL.revokeObjectURL(x.preview); renderOv(true); break; }
    case 'bd-rmphoto': if (clm.preview) URL.revokeObjectURL(clm.preview); clm.blob = null; clm.preview = ''; renderOv(true); break;
    case 'bd-submit': await submitClaim(); break;
    case 'bd-cancel': {
      if (!confirm('신고를 취소할까요?')) break;
      const { error } = await sb.rpc('cancel_claim', { p_claim: clm.id });
      if (error) { toast('취소하지 못했어요: ' + boardErr(error)); break; }
      await loadMyClaims(); clm = null; toast('신고를 취소했어요'); await openInqs(); render(true); break;
    }
  }
});
document.addEventListener('input', e => {
  const id = e.target.id, v = e.target.value;
  if (!inq && !clm) return;
  if (id === 'bd-plate') inq.plate = v;
  else if (id === 'bd-body') inq.body = v;
  else if (id === 'bd-contact') inq.contact = v;
  else if (id === 'bd-note') { clm.note = v; return; }
  else return;
  const btn = $('#bd-send'); if (btn) btn.disabled = inq.saving || !(inq.kind === 'plate' ? plateOK(inq.plate) : inq.body.trim().length >= 2);
});
document.addEventListener('change', e => {
  if (e.target.id === 'bd-info' && inq) inq.info = e.target.checked;
  if (e.target.id === 'bd-shot' && inq) {
    const list = [...e.target.files].slice(0, SHOT_MAX - inq.files.length);
    if (e.target.files.length > list.length) toast(`스크린샷은 ${SHOT_MAX}장까지 올릴 수 있어요`);
    Promise.all(list.map(f => resizeImage(f, 2000, 0.85))).then(bls => {
      if (!inq) return;
      bls.filter(Boolean).forEach(bl => { if (inq.files.length < SHOT_MAX) inq.files.push({ blob: bl, preview: URL.createObjectURL(bl) }); });
      renderOv(true);
    });
  }
  if (e.target.id === 'bd-file' && e.target.files[0] && clm) {
    resizeImage(e.target.files[0], 1600, 0.85).then(bl => { if (!bl) return; if (clm.preview) URL.revokeObjectURL(clm.preview); clm.blob = bl; clm.preview = URL.createObjectURL(bl); renderOv(true); });
  }
});
