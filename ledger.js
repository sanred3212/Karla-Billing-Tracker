// Ledger: grouped by unique patient across counseling, consultation, misc and rTMS
function makeLedgerKey(id, phone, name){
  id = String(id||'').trim(); phone = cleanPhone(phone); name = String(name||'').trim().toLowerCase();
  if(id) return 'id:' + id.toLowerCase();
  if(phone) return 'phone:' + phone;
  if(name) return 'name:' + name;
  return 'unknown:' + uid('ledger');
}
function ensureLedgerPatient(map, id, name, phone, email, age='', genderAtBirth=''){
  const key = makeLedgerKey(id, phone, name);
  if(!map[key]) map[key] = {
    key, patientId:String(id||'').trim(), patientName:String(name||'').trim() || 'Unnamed Patient',
    phone:String(phone||'').trim(), email:String(email||'').trim(), age:String(age||'').trim(), genderAtBirth:String(genderAtBirth||'').trim(),
    totalBilled:0, totalCut:0, sessionCount:0, lastVisit:'', types:new Set(), rtmsCourses:[], entries:[]
  };
  const p = map[key];
  if(!p.patientId && id) p.patientId = String(id).trim();
  if((!p.patientName || p.patientName === 'Unnamed Patient') && name) p.patientName = String(name).trim();
  if(!p.phone && phone) p.phone = String(phone).trim();
  if(!p.email && email) p.email = String(email).trim();
  if(!p.age && age) p.age = String(age).trim();
  if(!p.genderAtBirth && genderAtBirth) p.genderAtBirth = String(genderAtBirth).trim();
  return p;
}
function bumpLedgerPatient(p, {billed=0, cut=0, sessions=1, date='', type='', label='', notes='', details=null}){
  p.totalBilled += number(billed);
  p.totalCut += number(cut);
  p.sessionCount += number(sessions || 0);
  if(date && (!p.lastVisit || String(date) > String(p.lastVisit))) p.lastVisit = date;
  if(type) p.types.add(type);
  p.entries.push({date, type, label: label || type, billed:number(billed), cut:number(cut), sessions:number(sessions||0), notes:String(notes||''), details});
}
function ledgerFromState(){
  const map = {};
  (state.counseling||[]).forEach(e=>{
    const primary = participantPrimary(e.participants) || {};
    const lp = ensureLedgerPatient(map, primary.id || e.patientId, primary.name || e.patientName, primary.phone || e.phone, primary.email || e.email, primary.age || e.age, primary.genderAtBirth || e.genderAtBirth);
    bumpLedgerPatient(lp, {billed:e.amount, cut:e.payout, sessions:1, date:e.date, type:'Counseling', label: sessionLabel(e.subtype || e.type || 'Counseling'), notes:e.notes, details:e});
  });
  (state.consultations||[]).forEach(e=>{
    const lp = ensureLedgerPatient(map, e.patientId, e.patientName, e.phone, e.email, e.age, e.genderAtBirth);
    bumpLedgerPatient(lp, {billed:e.amount, cut:e.payout, sessions:1, date:e.date, type:'Consultation', label:'Consultation', notes:e.notes, details:e});
  });
  (state.miscellaneous||[]).forEach(e=>{
    const lp = ensureLedgerPatient(map, e.patientId, e.patientName || miscLabel(e.category, e.otherText), e.phone, e.email, e.age, e.genderAtBirth);
    bumpLedgerPatient(lp, {billed:e.amount, cut:e.payout, sessions:1, date:e.date, type:'Miscellaneous', label:miscLabel(e.category, e.otherText), notes:e.notes, details:e});
  });
  (state.rtmsPatients||[]).forEach(course=>{
    const lp = ensureLedgerPatient(map, course.patientId, course.patientName, course.phone, course.email, course.age, course.genderAtBirth);
    const collected = totalCollected(course);
    const bookedCut = (course.status === 'paid' || course.status === 'closed') ? safeRtmsBookedPayout(course) : 0;
    const sessions = totalSessions(course);
    const last = lastRtmsActivityDate(course) || course.startDate;
    bumpLedgerPatient(lp, {billed:collected, cut:bookedCut, sessions, date:last, type:'rTMS', label:`rTMS Course #${number(course.courseNo||1)}`, notes:course.notes, details:{course:true, hiddenFromDetail:true, patientId:course.patientId, courseId:course.id}});
    (course.installments||[]).forEach(inst=>{
      lp.entries.push({
        date:inst.date, type:'rTMS', label:`rTMS ${number(inst.amount)>0?'Payment':'Session'} · Course #${number(course.courseNo||1)}`,
        billed:number(inst.amount), cut:0, sessions:(Array.isArray(inst.sessionNumbers) && inst.sessionNumbers.length ? inst.sessionNumbers.length : number(inst.sessions||inst.sessionsDone||0)), sessionNumbers:Array.isArray(inst.sessionNumbers) ? inst.sessionNumbers.slice() : [], notes:String(inst.notes||''), details:{installment:true, instId:(inst.instId || inst.id), courseId:course.id}
      });
    });
    lp.rtmsCourses.push(course);
  });
  return Object.values(map).map(p=>{ p.types = Array.from(p.types); p.ltv = p.totalBilled + p.totalCut; p.rtmsCourses.sort((a,b)=>{
    const activeDelta = (b.status==='active') - (a.status==='active');
    if(activeDelta) return activeDelta;
    return number(a.courseNo||1) - number(b.courseNo||1);
  }); return p; });
}
function renderLedger(){
  const list = document.getElementById('ledgerList'); if(!list) return;
  const q = String(document.getElementById('ledgerSearch')?.value || '').toLowerCase().trim();
  const sort = document.getElementById('ledgerSort')?.value || 'recent';
  let rows = ledgerFromState();
  if(q){
    rows = rows.filter(p => `${p.patientId} ${p.patientName} ${p.phone} ${displayPhone(p.phone)}`.toLowerCase().includes(q));
  }
  rows.sort((a,b)=>{
    if(sort === 'billed') return b.totalBilled - a.totalBilled;
    if(sort === 'cut') return b.totalCut - a.totalCut;
    if(sort === 'name') return String(a.patientName).localeCompare(String(b.patientName));
    return String(b.lastVisit || '').localeCompare(String(a.lastVisit || '')) || b.totalBilled - a.totalBilled;
  });
  const totalBilled = rows.reduce((s,p)=>s+p.totalBilled,0);
  const totalCut = rows.reduce((s,p)=>s+p.totalCut,0);
  const totalSessions = rows.reduce((s,p)=>s+p.sessionCount,0);
  const activeRtms = state.rtmsPatients.filter(p=>p.status==='active').length;
  const summary = document.getElementById('ledgerSummary');
  if(summary){
    summary.innerHTML = [
      ['Patients', rows.length, `${totalSessions} total sessions`, 'dark'],
      ['Lifetime Billed', money(totalBilled), 'across shown patients', ''],
      ['Lifetime My Cut', money(totalCut), 'settled/entered cut', 'green'],
      ['Active rTMS', activeRtms, 'courses in progress', 'amber']
    ].map(([l,v,p,c])=>`<div class="metric ${c}"><label>${l}</label><div class="value">${v}</div><p>${p}</p></div>`).join('');
  }
  window._ledgerRowsByKey = {};
  window._ledgerRowsList = rows;
  rows.forEach((p, idx)=>{ p._ledgerIndex = idx; window._ledgerRowsByKey[p.key] = p; });
  if(!rows.length){ list.innerHTML = '<div class="card muted">No patients found in the ledger.</div>'; return; }
  list.innerHTML = rows.map(renderLedgerCard).join('');
  list.querySelectorAll('[data-ledger-idx]').forEach(card=>{
    card.addEventListener('click', ev=>{
      if(ev.target.closest('a,button,.phone-link')) return;
      openLedgerDetail(card.dataset.ledgerIdx);
    });
  });
  list.querySelectorAll('[data-ledger-view]').forEach(btn=>{
    btn.addEventListener('click', ev=>{
      ev.stopPropagation();
      openLedgerDetail(btn.dataset.ledgerView);
    });
  });
}

function renderLedgerCard(p){
  const typeBadges = p.types.map(t=>`<span class="badge ${t==='rTMS'?'rtms':t.toLowerCase()}">${escapeHtml(t)}</span>`).join('');
  const phone = phoneLinkHtml(p.phone, p.patientName) || '<span class="muted">No phone</span>';
  return `<div class="ledger-card card clickable-ledger" data-ledger-idx="${number(p._ledgerIndex)}" title="Click to view patient details">
    <div class="ledger-head">
      <div class="ledger-person">
        <div class="ledger-avatar">${escapeHtml(patientInitials(p.patientName))}</div>
        <div>
          <h2><span class="field-prefix">Name:</span> ${escapeHtml(p.patientName)}</h2>
          <div class="ledger-sub"><span class="patient-id-line"><span class="field-prefix">Patient ID:</span> ${escapeHtml(p.patientId || '—')}</span><span>${phone}</span>${p.email ? `<span class="ledger-email">Email: ${escapeHtml(p.email)}</span>` : ''}${p.age ? `<span>Age: ${escapeHtml(p.age)}</span>` : ''}${p.genderAtBirth ? `<span>Gender at birth: ${escapeHtml(p.genderAtBirth)}</span>` : ''}</div>
          <div class="badges">${typeBadges}</div>
        </div>
      </div>
      <div class="ledger-card-actions">
        <div class="ledger-ltv compact">
          <span>LTV</span>
          <b>${money(p.ltv)}</b>
          <small>Billed ${money(p.totalBilled)} + Cut ${money(p.totalCut)}</small>
        </div>
        <button type="button" class="secondary small ledger-view-btn" data-ledger-view="${number(p._ledgerIndex)}"><i class="ti ti-eye"></i> Details</button>
      </div>
    </div>
    <div class="ledger-stats">
      <div class="mini"><label>Total Billed</label><b>${money(p.totalBilled)}</b></div>
      <div class="mini"><label>Total Cut</label><b>${money(p.totalCut)}</b></div>
      <div class="mini"><label>Last Visit</label><b>${p.lastVisit ? fmtDate(p.lastVisit) : '—'}</b></div>
      <div class="mini"><label>Session Count</label><b>${p.sessionCount}</b></div>
    </div>
    ${p.rtmsCourses.length ? `<div class="ledger-timeline"><h3>rTMS Course Timeline</h3>${p.rtmsCourses.map(renderLedgerRtmsCourse).join('')}</div>` : ''}
  </div>`;
}
function renderLedgerRtmsCourse(c){
  const collected = totalCollected(c), sessions = totalSessions(c), rem = remainingAmount(c), prog = rtmsProgress(c);
  const last = lastRtmsActivityDate(c) || c.startDate;
  return `<div class="timeline-course ${c.status}">
    <div class="timeline-dot"></div>
    <div class="timeline-main">
      <div class="timeline-title"><b>Course #${number(c.courseNo||1)}</b><span class="badge ${c.status}">${titleCase(String(c.status||''))}</span><span class="badge ${sourceClass(c.source)}">${sourceLabel(c.source)}</span></div>
      <div class="timeline-meta">Started ${fmtDate(c.startDate)} · Last activity ${last ? fmtDate(last) : '—'} · Sessions ${sessions}/${number(c.plannedSessions||6)} · Collected ${money(collected)} of ${money(c.courseFee)}</div>
      ${c.status === 'active' ? `<div class="progress ledger-progress"><span style="width:${prog}%"></span></div><div class="timeline-meta">Remaining ${money(rem)} · Expected payout after settlement ${money(calculateRtmsPayoutForPatient(c))}</div>` : `<div class="timeline-meta">Booked cut ${money(safeRtmsBookedPayout(c))}${c.payoutDate ? ` · Settlement ${fmtDate(c.payoutDate)}` : ''}</div>`}
    </div>
  </div>`;
}


function ledgerCompletedSessionNumbers(course){
  const set = new Set();
  try {
    (course?.installments || []).forEach(inst => {
      if(Array.isArray(inst.sessionNumbers) && inst.sessionNumbers.length){
        inst.sessionNumbers.forEach(n => { if(number(n) > 0) set.add(number(n)); });
      } else {
        const count = number(inst.sessions || inst.sessionsDone || 0);
        for(let i=1;i<=count;i++) set.add(i);
      }
    });
  } catch(_) {}
  return Array.from(set).sort((a,b)=>a-b);
}
function safeRtmsBookedPayout(course){
  try {
    if(typeof calculateRtmsBookedPayout === 'function') return calculateRtmsBookedPayout(course);
  } catch(_) {}
  try {
    const expected = calculateRtmsPayoutForPatient(course);
    const fee = number(course?.courseFee);
    const paid = totalCollected(course || {});
    if(course?.status === 'closed' && fee > 0 && paid < fee) return Math.round(expected * Math.max(0, Math.min(1, paid / fee)));
    return expected;
  } catch(_) { return 0; }
}
function openLedgerDetail(key){
  const rows = window._ledgerRowsList || [];
  let p = null;
  if(key !== undefined && key !== null && String(key).match(/^\d+$/)) p = rows[number(key)];
  if(!p) p = window._ledgerRowsByKey?.[key];
  if(!p && key !== undefined && key !== null){
    const k = String(key);
    p = rows.find(r => String(r.key) === k || String(r.patientId||'') === k || String(r.patientName||'') === k);
  }
  const dialog = document.getElementById('ledgerDetailDialog');
  const body = document.getElementById('ledgerDetailBody');
  const title = document.getElementById('ledgerDetailTitle');
  const sub = document.getElementById('ledgerDetailSub');
  if(!dialog || !body || !title || !sub){ toast('Patient details popup is not available.'); return; }
  if(!p){ toast('Could not open this patient. Please refresh Ledger and try again.'); return; }
  try {
  const phone = phoneLinkHtml(p.phone, p.patientName) || '<span class="muted">No phone</span>';
  title.textContent = p.patientName || 'Patient details';
  sub.innerHTML = `<span class="field-prefix">Patient ID:</span> ${escapeHtml(p.patientId || '—')} · ${phone}${p.email ? ` · Email: ${escapeHtml(p.email)}` : ''}${p.age ? ` · Age: ${escapeHtml(p.age)}` : ''}${p.genderAtBirth ? ` · Gender at birth: ${escapeHtml(p.genderAtBirth)}` : ''}`;
  let entries = (p.entries||[]).filter(e => !(e.details && e.details.hiddenFromDetail));
  (p.rtmsCourses||[]).forEach(c=>{
    if(c.status === 'paid' || c.status === 'closed'){
      const payout = safeRtmsBookedPayout(c);
      const date = c.payoutDate || c.closeDate || lastRtmsActivityDate(c) || c.startDate || '';
      entries.push({
        date,
        type:'rTMS',
        label: c.status === 'closed' ? `rTMS Early Closure Payout · Course #${number(c.courseNo||1)}` : `rTMS Full Settlement · Course #${number(c.courseNo||1)}`,
        billed:0,
        cut:payout,
        sessions:0,
        notes: c.status === 'closed' ? 'Pro-rata payout booked after early closure.' : 'Full rTMS payout booked after settlement.',
        details:{settlement:true, courseId:c.id}
      });
    }
  });
  entries = entries.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const byDate = {};
  entries.forEach(e=>{ const d = e.date || 'No date'; (byDate[d] ||= []).push(e); });
  const entryHtml = Object.keys(byDate).sort((a,b)=>String(b).localeCompare(String(a))).map(date=>{
    const rows = byDate[date].map(e=>{
      let sessionText = `${number(e.sessions)} session${number(e.sessions)===1?'':'s'}`;
      if(Array.isArray(e.sessionNumbers) && e.sessionNumbers.length){
        sessionText = `Session ${e.sessionNumbers.join(', ')}`;
      }
      if(e.details?.instId){
        const course = (state.rtmsPatients||[]).find(c => c.id === e.details.courseId);
        const inst = course?.installments?.find(i => (i.instId || i.id) === e.details.instId || i.id === e.details.instId);
        const nums = inst && Array.isArray(inst.sessionNumbers) ? inst.sessionNumbers : [];
        if(nums.length){
          sessionText = `Session ${nums.join(', ')}`;
        }
      }
      if(e.details?.settlement){
        const course = (state.rtmsPatients||[]).find(c => c.id === e.details.courseId);
        const done = course ? ledgerCompletedSessionNumbers(course) : [];
        sessionText = done.length ? `Sessions done ${done.join(', ')}` : 'Settlement only';
      }
      return `<div class="ledger-detail-row">
      <div><span class="badge ${e.type==='rTMS'?'rtms':String(e.type||'').toLowerCase()}">${escapeHtml(e.type||'Entry')}</span> <span class="ledger-detail-label">${escapeHtml(e.label||'Entry')}</span>${e.notes ? `<div class="ledger-detail-note">${escapeHtml(e.notes)}</div>` : ''}</div>
      <div class="ledger-detail-money"><span>Billed ${money(e.billed)}</span><span>Cut ${money(e.cut)}</span><span>${escapeHtml(sessionText)}</span></div>
    </div>`;
    }).join('');
    return `<section class="ledger-detail-date"><h3>${date==='No date'?'No date':fmtDate(date)}</h3>${rows}</section>`;
  }).join('') || '<div class="empty">No transactions found.</div>';
  const rtmsHtml = (p.rtmsCourses||[]).length ? `<div class="ledger-detail-section"><h3><i class="ti ti-brain"></i> rTMS Course Timeline</h3>${p.rtmsCourses.map(renderLedgerRtmsCourse).join('')}</div>` : '';
  body.innerHTML = `
    <div class="ledger-detail-metrics">
      <div class="mini"><label>Total Billed</label><b>${money(p.totalBilled)}</b></div>
      <div class="mini"><label>Total Cut</label><b>${money(p.totalCut)}</b></div>
      <div class="mini"><label>LTV</label><b>${money(p.ltv)}</b></div>
      <div class="mini"><label>Last Visit</label><b>${p.lastVisit ? fmtDate(p.lastVisit) : '—'}</b></div>
      <div class="mini"><label>Sessions</label><b>${p.sessionCount}</b></div>
    </div>
    ${rtmsHtml}
    <div class="ledger-detail-section"><h3><i class="ti ti-history"></i> All sessions and payments</h3>${entryHtml}</div>`;
  if(typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','open');
  } catch(err) {
    title.textContent = p?.patientName || 'Patient details';
    sub.textContent = 'Unable to render the full detail view for this patient.';
    body.innerHTML = '<div class="card warn">Some stored data for this patient was unusual. The ledger card is still safe, but the detail view could not be rendered. Try editing or re-saving the patient entry.</div>';
    if(typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','open');
  }
}
function closeLedgerDetail(){
  const dialog = document.getElementById('ledgerDetailDialog');
  if(dialog?.close) dialog.close(); else dialog?.removeAttribute('open');
}
(function initLedgerDetailDialog(){
  document.addEventListener('DOMContentLoaded', ()=>{
    const close = document.getElementById('closeLedgerDetailDialog');
    if(close) close.addEventListener('click', closeLedgerDetail);
    const printBtn = document.getElementById('printLedgerDetailDialog');
    if(printBtn) printBtn.addEventListener('click', ()=>{
      document.body.classList.add('printing-ledger-detail');
      setTimeout(()=>window.print(), 30);
      setTimeout(()=>document.body.classList.remove('printing-ledger-detail'), 800);
    });
  });
})();
