function escapeHtml(v){ return String(v ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[ch])); }
function uid(prefix='id'){ return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`; }
function todayISO(){ return new Date().toISOString().slice(0,10); }
function monthKey(date){ return String(date || '').slice(0,7); }
function formatMonth(key){ if(!key) return 'All months'; const [y,m]=key.split('-').map(Number); return new Date(y,m-1,1).toLocaleDateString('en-IN',{month:'long',year:'numeric'}); }
function fmtDate(iso){
  if(!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m) return String(iso);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const y = m[1], mo = Number(m[2]), d = m[3];
  return `${d}-${months[mo-1] || m[2]}-${y}`;
}
const formatDate = fmtDate;
function money(n){ n = number(n); return '₹' + n.toLocaleString('en-IN', {maximumFractionDigits:0}); }
function pct(n){ return `${number(n).toFixed(0)}%`; }
function stripNumberFormatting(v){ return String(v ?? '').replace(/,/g,'').replace(/[^0-9.\-]/g,''); }
function number(v){
  if(v && typeof v === 'object' && 'value' in v) v = v.value;
  const cleaned = stripNumberFormatting(v);
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}
function formatIndianNumberString(v){
  let raw = stripNumberFormatting(v);
  if(raw === '' || raw === '-' || raw === '.') return raw;
  const neg = raw.startsWith('-'); if(neg) raw = raw.slice(1);
  let [whole, dec] = raw.split('.');
  whole = (whole || '0').replace(/^0+(?=\d)/,'');
  let out = whole;
  if(whole.length > 3){
    const last3 = whole.slice(-3);
    const rest = whole.slice(0,-3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    out = rest + ',' + last3;
  }
  if(dec !== undefined) out += '.' + dec.slice(0,2);
  return (neg ? '-' : '') + out;
}
const COMMA_NUMBER_SELECTOR = 'input[name="amount"], input[name="payout"], input[name="courseFee"], input[name="totalPayout"], input#monthlyTarget, input[data-rate]';
function formatCommaInput(input){
  if(!input || input.value === '') return;
  const formatted = formatIndianNumberString(input.value);
  input.value = formatted;
}
function setupCommaNumberInputs(root=document){
  (root || document).querySelectorAll(COMMA_NUMBER_SELECTOR).forEach(input=>{
    if(input.name === 'cutPercent' || input.name === 'plannedSessions' || input.name === 'baselineRmt') return;
    if(input.type === 'number') input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    if(input.dataset.commaNumberWired !== '1'){
      input.addEventListener('input', ()=>{
        const clean = stripNumberFormatting(input.value);
        if(clean === ''){ input.value=''; return; }
        input.value = formatIndianNumberString(clean);
        try{ input.setSelectionRange(input.value.length, input.value.length); }catch(_){ }
      });
      input.addEventListener('blur', ()=>formatCommaInput(input));
      input.dataset.commaNumberWired = '1';
    }
    formatCommaInput(input);
  });
}
function startCommaNumberObserver(){
  if(window.__commaNumberObserverStarted) return;
  window.__commaNumberObserverStarted = true;
  const obs = new MutationObserver(muts=>{
    for(const m of muts){
      if(m.addedNodes && m.addedNodes.length){ setupCommaNumberInputs(document); break; }
    }
  });
  obs.observe(document.body, {childList:true, subtree:true});
}

function typeKey(sessionType, source){ return `${sessionType}_${source}`; }
function sourceLabel(source){
  if(source === 'own') return 'Own Patient';
  if(source === 'clinic_jubilee') return 'Clinic Jubilee Hills';
  if(source === 'clinic_kukatpally') return 'Clinic Kukatpally';
  return 'Clinic Patient';
}
function sourceClass(source){ return source === 'own' ? 'own' : 'clinic'; }
function sessionLabel(t){
  return t === 'family' ? 'Family' : t === 'couples' ? 'Couples' : t === 'individual' ? 'Individual' : t === 'consultation' ? 'Consultation' : t === 'misc' ? 'Miscellaneous' : t === 'rtms' ? 'rTMS' : t;
}
function miscLabel(c, other){
  const map={first_visit:'1st Visit', online_session:'Online Session', intern_training:'Intern Training', other:'Other'};
  return c==='other' && other ? `Other — ${other}` : (map[c] || c || 'Miscellaneous');
}
function parseSubtype(subtype){
  const parts=String(subtype||'individual_own').split('_');
  const source=parts.pop();
  return {sessionType:parts.join('_'), source};
}
function participantPrimary(participants){ return (participants||[]).find(p=>p.name||p.id||p.phone) || {id:'',name:'',phone:''}; }
function patientInitials(name){ return String(name||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase() || '?'; }
function toast(msg){ const el=document.getElementById('toast'); el.textContent=msg; el.className='toast show'; clearTimeout(toast._t); toast._t=setTimeout(()=>el.className='toast',2200); }
function confirmAction(opts={}){
  const dlg=document.getElementById('deleteConfirmDialog');
  if(!dlg) return Promise.resolve(true);
  const title=document.getElementById('deleteConfirmTitle');
  const msg=document.getElementById('deleteConfirmMessage');
  const details=document.getElementById('deleteConfirmDetails');
  const ok=document.getElementById('deleteConfirmOk');
  const cancel=document.getElementById('deleteConfirmCancel');
  title.innerHTML = opts.title || '<i class="ti ti-alert-triangle"></i> Confirm deletion';
  msg.textContent = opts.message || 'Are you sure you want to delete this item?';
  details.innerHTML = opts.details ? escapeHtml(opts.details) : '';
  ok.innerHTML = opts.okText || '<i class="ti ti-trash"></i> Delete';
  ok.className = opts.okClass || 'danger-btn';
  return new Promise(resolve=>{
    let done=false;
    function cleanup(result){
      if(done) return; done=true;
      ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel);
      dlg.removeEventListener('cancel', onCancel);
      try{ dlg.close(); }catch(_){ }
      resolve(result);
    }
    function onOk(){ cleanup(true); }
    function onCancel(e){ if(e) e.preventDefault(); cleanup(false); }
    ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel);
    dlg.addEventListener('cancel', onCancel);
    if(typeof dlg.showModal === 'function') dlg.showModal(); else cleanup(true);
  });
}

function download(filename, content, type='text/plain') { const blob=new Blob([content],{type}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click(); URL.revokeObjectURL(a.href); }
function distinctMonths(){
  const set = new Set();
  state.counseling.forEach(e=>set.add(monthKey(e.date)));
  (state.consultations||[]).forEach(e=>set.add(monthKey(e.date)));
  (state.miscellaneous||[]).forEach(e=>set.add(monthKey(e.date)));
  state.rtmsPatients.forEach(p=>{ (p.installments||[]).forEach(i=>set.add(monthKey(i.date))); if(p.payoutDate) set.add(monthKey(p.payoutDate)); });
  set.add(monthKey(todayISO()));
  return Array.from(set).filter(Boolean).sort().reverse();
}

function cleanPhone(phone){ return String(phone||'').replace(/\D/g,''); }
function formatIndianPhone(phone){
  let d = cleanPhone(phone);
  if(d.length === 10) d = '91' + d;
  if(d.length === 11 && d.startsWith('0')) d = '91' + d.slice(1);
  return d;
}
function displayPhone(phone){
  const d = cleanPhone(phone);
  if(!d) return '';
  if(d.length === 10) return d.replace(/(\d{5})(\d{5})/, '$1 $2');
  if(d.length === 12 && d.startsWith('91')) return '+91 ' + d.slice(2).replace(/(\d{5})(\d{5})/, '$1 $2');
  return phone;
}
function rememberPhone(id, name, phone, extra={}){
  id = String(id||'').trim(); name = String(name||'').trim(); phone = String(phone||'').trim();
  if(!id) return;
  state._phones = state._phones || S._phones || {};
  S._phones = state._phones;
  state._phones[id] = state._phones[id] || {};
  if(name) state._phones[id].name = name;
  if(phone) state._phones[id].phone = phone;
  ['email','age','genderAtBirth'].forEach(k=>{ if(extra && extra[k] !== undefined && String(extra[k]).trim() !== '') state._phones[id][k] = String(extra[k]).trim(); });
}
function phoneLookup(id){ return (S._phones || state._phones || {})[String(id||'').trim()] || null; }
function attachPhoneAutofill(idInput, nameInput, phoneInput, emailInput=null, ageInput=null, genderInput=null){
  if(!idInput || idInput.dataset.phoneAutofill === '1') return;
  const applyHit = (force=false)=>{
    const hit = phoneLookup(idInput.value);
    if(!hit) return;
    if(nameInput && (force || !nameInput.value) && hit.name) nameInput.value = hit.name;
    if(phoneInput && (force || !phoneInput.value) && hit.phone) phoneInput.value = hit.phone;
    if(emailInput && (force || !emailInput.value) && hit.email) emailInput.value = hit.email;
    if(ageInput && (force || !ageInput.value) && hit.age) ageInput.value = hit.age;
    if(genderInput && (force || !genderInput.value) && hit.genderAtBirth) genderInput.value = hit.genderAtBirth;
  };
  idInput.addEventListener('input', ()=>applyHit(false));
  idInput.addEventListener('blur', ()=>applyHit(true));
  idInput.dataset.phoneAutofill = '1';
}
function wireParticipantPhoneAutofill(root){
  (root || document).querySelectorAll('.participant-row').forEach(row=>{
    attachPhoneAutofill(row.querySelector('[data-pid], [data-edit-pid]'), row.querySelector('[data-pname], [data-edit-pname]'), row.querySelector('[data-phone], [data-edit-phone]'), row.querySelector('[data-email], [data-edit-email]'), row.querySelector('[data-age], [data-edit-age]'), row.querySelector('[data-gender], [data-edit-gender]'));
  });
}
function phoneLinkHtml(phone, name){
  const p = String(phone||'').trim(); if(!p) return '';
  return `<a href="#" class="phone-link" data-phone="${escapeAttr(p)}" data-name="${escapeAttr(name||'Patient')}">${displayPhone(p)}</a>`;
}
const REFERRAL_SOURCES = ['Direct Walk-in','Google','Practo','Physician','Existing Patient','Social Media','Hospital Network','Others'];
function referralValue(form){
  const src=form?.elements?.referralSource?.value || '';
  const other=form?.elements?.referralOther?.value?.trim() || '';
  return (src === 'Others' || src === 'Physician') && other ? other : src;
}
function referralSelectHtml(value=''){
  const v=String(value||'');
  const known=REFERRAL_SOURCES.includes(v) ? v : (v ? 'Others' : '');
  return REFERRAL_SOURCES.map(x=>`<option value="${escapeAttr(x)}" ${x===known?'selected':''}>${escapeHtml(x)}</option>`).join('');
}
function setupReferralFields(root=document){
  root.querySelectorAll('.referral-select').forEach(sel=>{
    if(!sel.innerHTML.trim()) sel.innerHTML = referralSelectHtml(sel.dataset.value||'');
    const wrap=sel.closest('form, .dialog-card')?.querySelector('.referral-other-wrap');
    const other=wrap?.querySelector('input');
    const label=wrap?.querySelector('.referral-detail-label');
    const update=()=>{
      if(!wrap) return;
      const needsDetail = sel.value === 'Others' || sel.value === 'Physician';
      wrap.classList.toggle('hidden', !needsDetail);
      if(label) label.textContent = sel.value === 'Physician' ? 'Physician Name' : 'Other Referral';
      if(other){
        other.placeholder = sel.value === 'Physician' ? 'Enter physician name' : 'Specify referral source';
        if(needsDetail && !other.value && sel.dataset.other) other.value=sel.dataset.other;
      }
    };
    if(sel.dataset.referralWired !== '1'){ sel.addEventListener('change', update); sel.dataset.referralWired='1'; }
    update();
  });
}
function referralLabel(source, other){
  if(source === 'Physician' && other) return 'Physician: ' + other;
  if(source === 'Others' && other) return other;
  return source || 'Not specified';
}
const MESSAGE_TEMPLATE_META = {
  appointment: {title:'Appointment Reminder', subject:'Appointment reminder'},
  rtms: {title:'rTMS Session Reminder', subject:'rTMS session reminder'},
  payment: {title:'Payment Pending', subject:'Payment pending'},
  thanks: {title:'Thank You', subject:'Thank you'}
};
function messageBody(key, name){
  const patient = String(name||'Patient').trim() || 'Patient';
  const raw = String((S.messageTemplates && S.messageTemplates[key]) || DEFAULT_STATE.settings.messageTemplates[key] || '').trim();
  return `Dear ${patient},\n\n${raw}\n\nDr. Vinya Konijeti\nKARLA Mind & Neuromodulation`;
}
const MESSAGE_TEMPLATES = Object.fromEntries(Object.entries(MESSAGE_TEMPLATE_META).map(([key,meta])=>[key,{...meta, body:(name)=>messageBody(key,name)}]));
let currentMessageTarget = {phone:'', name:'Patient', template:'appointment'};
function openMessagePicker(phone, name){
  const dlg=document.getElementById('messageDialog'); if(!dlg) return;
  currentMessageTarget={phone:String(phone||''), name:String(name||'Patient').trim() || 'Patient', template:'appointment'};
  document.getElementById('msgPatientName').textContent=currentMessageTarget.name;
  document.getElementById('msgPatientPhone').textContent=displayPhone(currentMessageTarget.phone) || currentMessageTarget.phone;
  const list=document.getElementById('msgTemplateList');
  list.innerHTML=Object.entries(MESSAGE_TEMPLATES).map(([key,t])=>`<button type="button" class="template-btn ${key==='appointment'?'active':''}" data-template="${key}"><b>${t.title}</b><span>${t.body(currentMessageTarget.name)}</span></button>`).join('');
  updateMessagePreview();
  dlg.showModal();
}
function updateMessagePreview(){
  const t=MESSAGE_TEMPLATES[currentMessageTarget.template] || MESSAGE_TEMPLATES.appointment;
  document.getElementById('msgPreview').value=t.body(currentMessageTarget.name);
}
function wireMessagePicker(){
  document.body.addEventListener('click', e=>{
    const link=e.target.closest('.phone-link');
    if(link){ e.preventDefault(); openMessagePicker(link.dataset.phone, link.dataset.name); return; }
    const tb=e.target.closest('.template-btn');
    if(tb){ document.querySelectorAll('.template-btn').forEach(x=>x.classList.remove('active')); tb.classList.add('active'); currentMessageTarget.template=tb.dataset.template; updateMessagePreview(); }
  });
  document.getElementById('closeMessageDialog')?.addEventListener('click',()=>document.getElementById('messageDialog').close());
  document.getElementById('sendWhatsappBtn')?.addEventListener('click',()=>{
    const phone=formatIndianPhone(currentMessageTarget.phone); if(!phone) return toast('No valid phone number');
    const msg=document.getElementById('msgPreview').value || '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  });
  document.getElementById('sendEmailBtn')?.addEventListener('click',()=>{
    const t=MESSAGE_TEMPLATES[currentMessageTarget.template] || MESSAGE_TEMPLATES.appointment;
    const body=document.getElementById('msgPreview').value || '';
    window.location.href=`mailto:?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(body)}`;
  });
}

function getCutForCounseling(sessionType, source){ return number(S.cuts[typeKey(sessionType,source)]); }
function getCutForConsultation(){ return number(S.cuts.consultation_own); }
function getCutForMisc(category){ return number(S.cuts[`misc_${category}`]); }
function calculateCounselPayout(sessionType, source, amount){ return Math.round(number(amount) * getCutForCounseling(sessionType, source) / 100); }
function calculateConsultPayout(amount){ return Math.round(number(amount) * getCutForConsultation() / 100); }
function calculateMiscPayout(category, amount){ return Math.round(number(amount) * getCutForMisc(category) / 100); }
let RTMS_RATES = {
  own: { defaultCourse: 21000, payoutPercent: 50 },
  jubilee: { defaultCourse: 21000, perSession: 750 },
  kukatpally: { defaultCourse: 15000, perSession: 500 }
};
function syncRtmsRates(){
  RTMS_RATES.own.defaultCourse = number(S.rates.rtms_own_defaultCourse) || 21000;
  RTMS_RATES.jubilee.defaultCourse = number(S.rates.rtms_jubilee_defaultCourse) || 21000;
  RTMS_RATES.kukatpally.defaultCourse = number(S.rates.rtms_kukatpally_defaultCourse) || 15000;
  RTMS_RATES.jubilee.perSession = number(S.rates.rtms_jubilee_perSession) || 750;
  RTMS_RATES.kukatpally.perSession = number(S.rates.rtms_kukatpally_perSession) || 500;
}
syncRtmsRates();

function rtmsDefaultCourseFee(source){
  syncRtmsRates();
  if(source === 'own') return RTMS_RATES.own.defaultCourse;
  if(source === 'clinic_kukatpally') return RTMS_RATES.kukatpally.defaultCourse;
  return RTMS_RATES.jubilee.defaultCourse;
}
function rtmsPerSessionRate(source){
  syncRtmsRates();
  if(source === 'clinic_kukatpally') return RTMS_RATES.kukatpally.perSession;
  if(source === 'clinic_jubilee') return RTMS_RATES.jubilee.perSession;
  return 0;
}
function calculateRtmsDefaultPayout(source, courseFee, plannedSessions){
  syncRtmsRates();
  const allotted = number(plannedSessions || 6);
  if(source === 'own') return Math.round(number(courseFee) * (RTMS_RATES.own.payoutPercent / 100));
  if(source === 'clinic_kukatpally') return RTMS_RATES.kukatpally.perSession * allotted;
  return RTMS_RATES.jubilee.perSession * allotted;
}
function calculateRtmsPayoutForPatient(p){
  if(p && number(p.totalPayout) > 0) return number(p.totalPayout);
  return calculateRtmsDefaultPayout(p?.source, p?.courseFee, p?.plannedSessions);
}
function calculateRtmsBookedPayout(p){
  if(!p) return 0;
  const fullPayout = calculateRtmsPayoutForPatient(p);
  const paid = totalCollected(p);
  const fee = number(p.courseFee);
  if(p.status === 'closed' && fee > 0 && paid < fee){
    return Math.round(fullPayout * Math.max(0, Math.min(1, paid / fee)));
  }
  return fullPayout;
}
function recalculateRtmsPayout(p, force=false){
  if(!p) return 0;
  if(p.payoutManual && !force) return number(p.totalPayout);
  p.totalPayout = calculateRtmsDefaultPayout(p.source, p.courseFee, p.plannedSessions);
  p.payoutManual = false;
  return p.totalPayout;
}
function rtmsPayoutRuleLabel(p){
  if(!p) return '';
  syncRtmsRates();
  if(p.source === 'own') return `${RTMS_RATES.own.payoutPercent}% of course fee, paid only after full settlement`;
  if(p.source === 'clinic_kukatpally') return `₹${RTMS_RATES.kukatpally.perSession} × ${number(p.plannedSessions||6)} allotted sessions, paid only after full settlement`;
  return `₹${RTMS_RATES.jubilee.perSession} × ${number(p.plannedSessions||6)} allotted sessions, paid only after full settlement`;
}
function totalCollected(p){ return (p.installments||[]).reduce((s,i)=>s+number(i.amount),0); }
function totalSessions(p){ return (p.installments||[]).reduce((s,i)=>s+(Array.isArray(i.sessionNumbers)&&i.sessionNumbers.length ? i.sessionNumbers.length : number(i.sessions)),0); }
function doneSessionNumbers(p, excludeInstallmentId){
  const set=new Set();
  (p.installments||[]).forEach(i=>{
    if(excludeInstallmentId && i.id === excludeInstallmentId) return;
    (i.sessionNumbers||[]).forEach(n=>set.add(Number(n)));
  });
  return set;
}
function lastRtmsActivityDate(p){
  const dates=[p.startDate].concat((p.installments||[]).map(i=>i.date)).filter(Boolean).sort();
  return dates[dates.length-1] || p.startDate || '';
}
function daysBetween(a,b){
  if(!a||!b) return 0;
  const da=new Date(a+'T00:00:00'), db=new Date(b+'T00:00:00');
  return Math.round((db-da)/86400000);
}
function isRtmsDropoutRisk(p){
  if(!p || p.status !== 'active') return false;
  const last=lastRtmsActivityDate(p); if(!last) return false;
  return daysBetween(last, todayISO()) >= 7;
}
function estimateRtmsCompletionDate(p){
  if(!p || p.status !== 'active') return '';
  const inst=(p.installments||[]).filter(i=>i.date && ((i.sessionNumbers||[]).length || number(i.sessions))).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  if(inst.length < 2) return '';
  const first=inst[0].date, last=inst[inst.length-1].date;
  const done=totalSessions(p), remaining=Math.max(0, number(p.plannedSessions||6)-done);
  if(done<=0 || remaining<=0) return '';
  const span=Math.max(1, daysBetween(first,last));
  const sessionsPerDay=done/span;
  if(!sessionsPerDay) return '';
  const addDays=Math.ceil(remaining/sessionsPerDay);
  const d=new Date(last+'T00:00:00'); d.setDate(d.getDate()+addDays);
  return d.toISOString().slice(0,10);
}
function rtmsCourseLineage(p){
  if(!p) return [];
  const key=p.rootPatientKey || p.patientId;
  return state.rtmsPatients.filter(x=>(x.rootPatientKey||x.patientId)===key && x.id!==p.id && number(x.courseNo||1)<number(p.courseNo||1) && (x.status==='paid'||x.status==='closed')).sort((a,b)=>number(a.courseNo||1)-number(b.courseNo||1));
}
function remainingAmount(p){ return Math.max(0, number(p.courseFee)-totalCollected(p)); }
function rtmsProgress(p){ return p.courseFee ? Math.min(100, totalCollected(p)/p.courseFee*100) : 0; }
function allHistoryItems(){
  if(typeof syncAllRtmsInstallments === 'function') syncAllRtmsInstallments({recheck:false});
  const items = [];
  state.counseling.forEach(e => items.push({...e, historyType:'counseling', sortDate:e.date, displayAmount:e.amount, displayPayout:e.payout}));
  (state.consultations||[]).forEach(e => items.push({...e, historyType:'consultation', sortDate:e.date, displayAmount:e.amount, displayPayout:e.payout}));
  (state.miscellaneous||[]).forEach(e => items.push({...e, historyType:'misc', sortDate:e.date, displayAmount:e.amount, displayPayout:e.payout}));
  (state.sessions||[]).filter(s=>s.type==='rtms').forEach(s => {
    const p = (state.rtmsPatients||[]).find(x=>x.id===s.parentId || x.id===s.rtmsPatientId) || {};
    items.push({
      ...s,
      id:s.instId || s.id,
      parentId:s.parentId || p.id,
      historyType:'rtms',
      sortDate:s.date,
      date:s.date,
      patientId:s.patientId || p.patientId,
      patientName:s.patientName || p.patientName,
      phone:s.phone || p.phone || '',
      source:s.source || p.source,
      referralSource:s.referralSource || p.referralSource || '',
      referralOther:s.referralOther || p.referralOther || '',
      displayAmount:number(s.amount),
      displayPayout:0
    });
  });
  state.rtmsPatients.forEach(p => {
    const paid = totalCollected(p);
    const fullSettlementReached = paid >= number(p.courseFee);
    const hasPayout = p.payoutDate && (p.status === 'paid' || p.status === 'closed') && (fullSettlementReached || p.status === 'closed');
    if(hasPayout){
      const base = fullSettlementReached ? number(p.courseFee) : paid;
      const payout = typeof calculateRtmsBookedPayout === 'function' ? calculateRtmsBookedPayout(p) : calculateRtmsPayoutForPatient(p);
      const note = p.status === 'closed' && !fullSettlementReached ? 'Early closure pro-rata payout' : (p.status === 'closed' ? 'Closed after full settlement' : 'Full course settlement');
      items.push({id:`payout_${p.id}`, parentId:p.id, historyType:'rtmsPayout', sortDate:p.payoutDate, date:p.payoutDate, patientId:p.patientId, patientName:p.patientName, phone:p.phone||'', source:p.source, referralSource:p.referralSource||'', referralOther:p.referralOther||'', amount:base, sessions:totalSessions(p), notes:note, displayAmount:base, displayPayout:payout});
    }
  });
  return items.sort((a,b)=>String(b.sortDate).localeCompare(String(a.sortDate)) || String(b.id).localeCompare(String(a.id)));
}
