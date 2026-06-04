let selectedRtmsSessions = new Set();
let selectedRtmsEditSessions = new Set();

function evaluateRtmsStatus(p, payoutDate){
  if(!p) return;
  const paid = totalCollected(p);
  const fee = number(p.courseFee);
  const isFullySettled = fee > 0 && paid >= fee;

  // Closed courses can still generate a pro-rata payout when collection is partial.
  if(p.status === 'closed'){
    p.closedDate = p.closedDate || todayISO();
    p.payoutDate = p.payoutDate || payoutDate || todayISO();
    p.closedPayout = typeof calculateRtmsBookedPayout === 'function' ? calculateRtmsBookedPayout(p) : calculateRtmsPayoutForPatient(p);
    return;
  }

  // Payment settlement and session completion are separate. A patient may pay the full
  // amount in session 1; payout is booked immediately, but remaining sessions can
  // still be logged until all planned sessions are completed or the course is closed.
  if(isFullySettled) {
    p.status = 'paid';
    p.payoutDate = p.payoutDate || payoutDate || todayISO();
  } else {
    p.status = 'active';
    p.payoutDate = '';
    p.closedPayout = 0;
  }
}



function makeRtmsMirrorSession(p, inst){
  if(!p || !inst) return null;
  if(!inst.id) inst.id = uid('inst');
  if(!inst.instId) inst.instId = inst.id;
  const nums = Array.isArray(inst.sessionNumbers) ? inst.sessionNumbers : [];
  return {
    id: inst.sessionMirrorId || `rtms_session_${inst.instId}`,
    type: 'rtms',
    historyType: 'rtms',
    instId: inst.instId,
    parentId: p.id,
    rtmsPatientId: p.id,
    date: inst.date || todayISO(),
    sortDate: inst.date || todayISO(),
    patientId: p.patientId,
    patientName: p.patientName,
    phone: p.phone || '',
    source: inst.sourceAtTime || p.source,
    referralSource: p.referralSource || '',
    referralOther: p.referralOther || '',
    amount: number(inst.amount),
    sessions: nums.length ? nums.length : number(inst.sessions),
    sessionNumbers: nums,
    notes: inst.notes || '',
    edited: !!inst.edited || !!inst.editedAt,
    displayAmount: number(inst.amount),
    displayPayout: 0
  };
}
function syncRtmsInstallmentToSessions(p, inst){
  if(!p || !inst) return;
  state.sessions = state.sessions || [];
  const mirror = makeRtmsMirrorSession(p, inst);
  if(!mirror) return;
  inst.instId = mirror.instId;
  inst.sessionMirrorId = mirror.id;
  const idx = state.sessions.findIndex(x => x && x.type === 'rtms' && x.instId === mirror.instId);
  if(idx >= 0) state.sessions[idx] = Object.assign({}, state.sessions[idx], mirror);
  else state.sessions.push(mirror);
}
function removeRtmsSessionMirror(instId){
  if(!instId) return;
  state.sessions = (state.sessions || []).filter(x => !(x && x.type === 'rtms' && x.instId === instId));
}
function syncAllRtmsInstallments(opts={}){
  state.sessions = state.sessions || [];
  const valid = new Set();
  (state.rtmsPatients || []).forEach(p => {
    p.installments = p.installments || [];
    p.installments.forEach(inst => {
      syncRtmsInstallmentToSessions(p, inst);
      valid.add(inst.instId || inst.id);
    });
    if(opts.recheck) evaluateRtmsStatus(p, p.payoutDate || lastRtmsActivityDate(p) || todayISO());
  });
  state.sessions = state.sessions.filter(x => !(x && x.type === 'rtms') || valid.has(x.instId));
  if(state.settings) state.settings.sessions = state.sessions;
}

function updateRtmsPatientDefaults(){
  const f=document.getElementById('rtmsPatientForm'); if(!f) return;
  const source=f.elements.source.value;
  const courseFeeInput=f.elements.courseFee;
  const plannedInput=f.elements.plannedSessions;
  const payoutInput=f.elements.totalPayout;

  // Only auto-fill course fee when opening the form or changing patient source.
  // Do not fight the user while they backspace/delete the field.
  if(updateRtmsPatientDefaults.force) { courseFeeInput.value = formatIndianNumberString(rtmsDefaultCourseFee(source)); formatCommaInput(courseFeeInput); }

  // Sessions may be temporarily blank while editing. Use 6 only for calculation fallback,
  // but keep the visible field exactly as the user typed.
  const fee = courseFeeInput.value === '' ? 0 : number(courseFeeInput.value);
  const sessionsForCalc = plannedInput.value === '' ? 0 : number(plannedInput.value);
  const computed = calculateRtmsDefaultPayout(source, fee, sessionsForCalc);

  // Total payout updates live with source/course fee/sessions unless manually overridden.
  if(payoutInput && (updateRtmsPatientDefaults.force || payoutInput.dataset.manual !== '1')){
    payoutInput.value = computed || '';
    payoutInput.dataset.manual = '0';
  }
  const payoutForPreview = payoutInput?.value === '' ? computed : number(payoutInput?.value || computed);
  const temp={source, courseFee:fee, plannedSessions:sessionsForCalc || 6, totalPayout:payoutForPreview};
  const prev=document.getElementById('rtmsRulePreview');
  if(prev){ prev.textContent = `${rtmsPayoutRuleLabel(temp)} · Payout ${money(calculateRtmsPayoutForPatient(temp))} · ₹0 until settlement.`; prev.classList.add('show'); }
}


function updateRtmsClinicalDerivedFields(opts={}){
  const f=document.getElementById('rtmsPatientForm'); if(!f) return;
  const rmt=number(f.elements.baselineRmt?.value);
  const ti=f.elements.targetIntensity;
  if(!ti) return;
  const suggested = rmt ? `${(rmt*1.2).toFixed(1)}` : '';
  // Target intensity is editable. Only suggest 120% of RMT when opening a new
  // form or when the field is blank; never overwrite a manually entered value.
  if(opts.forceSuggest || (!ti.value && ti.dataset.manual !== '1')){
    ti.value = suggested;
    ti.dataset.manual = '0';
  }
}
function applyRtmsProtocolPreset(){
  const f=document.getElementById('rtmsPatientForm'); if(!f) return;
  const preset=f.elements.protocolPreset?.value || '';
  if(!preset) { updateRtmsClinicalDerivedFields(); return; }
  if(preset.includes('MDD')) { if(f.elements.targetSite) f.elements.targetSite.value='Left DLPFC'; if(f.elements.suggestedFrequency) f.elements.suggestedFrequency.value='10 Hz High-Frequency'; }
  else if(preset.includes('Anxiety')) { if(f.elements.targetSite) f.elements.targetSite.value='Right DLPFC'; if(f.elements.suggestedFrequency) f.elements.suggestedFrequency.value='1 Hz Low-Frequency'; }
  else if(preset.includes('Bilateral')) { if(f.elements.targetSite) f.elements.targetSite.value='Bilateral paired sequential'; if(f.elements.suggestedFrequency) f.elements.suggestedFrequency.value='Sequential left/right protocol'; }
  else if(preset.includes('OCD')) { if(f.elements.targetSite) f.elements.targetSite.value='SMA'; if(f.elements.suggestedFrequency) f.elements.suggestedFrequency.value='OCD/SMA protocol'; }
  else if(preset.includes('Theta')) { if(f.elements.suggestedFrequency) f.elements.suggestedFrequency.value='iTBS / cTBS'; }
  updateRtmsClinicalDerivedFields();
}
function rtmsClinicalDataFromForm(f){
  return {
    diagnosis:f.elements.diagnosis?.value.trim() || '',
    chiefComplaints:f.elements.chiefComplaints?.value.trim() || '',
    coWorkingDoctor:f.elements.coWorkingDoctor?.value.trim() || '',
    targetSite:f.elements.targetSite?.value || '',
    suggestedFrequency:f.elements.suggestedFrequency?.value.trim() || '',
    baselineRmt:number(f.elements.baselineRmt?.value),
    targetIntensity:f.elements.targetIntensity?.value || '',
    protocolPreset:f.elements.protocolPreset?.value || ''
  };
}
function fillRtmsClinicalForm(f,p){
  ['diagnosis','chiefComplaints','coWorkingDoctor','targetSite','suggestedFrequency','protocolPreset'].forEach(k=>{ if(f.elements[k]) f.elements[k].value = p?.[k] || ''; });
  if(f.elements.baselineRmt) f.elements.baselineRmt.value = p?.baselineRmt || '';
  if(f.elements.targetIntensity){
    f.elements.targetIntensity.value = p?.targetIntensity || '';
    f.elements.targetIntensity.dataset.manual = p?.targetIntensity ? '1' : '0';
  }
  updateRtmsClinicalDerivedFields({forceSuggest: !p || !p.targetIntensity});
}
function rtmsSiteIcon(site){
  const s=(site||'').toLowerCase();
  if(s.includes('left')) return '◀';
  if(s.includes('right')) return '▶';
  if(s.includes('bilateral')) return '↔';
  if(s.includes('sma')) return '◆';
  if(s.includes('ofc')) return '●';
  return '◎';
}
function sessionDateArray(p){
  const arr=[];
  (p.installments||[]).forEach(inst=>{
    (inst.sessionNumbers||[]).forEach(n=>{ if(inst.date) arr.push({n:Number(n), date:inst.date}); });
  });
  return arr.sort((a,b)=>a.n-b.n);
}
function rtmsGapIssues(p, thresholdHours=72){
  const a=sessionDateArray(p); const issues=[];
  for(let i=1;i<a.length;i++){
    const d1=new Date(a[i-1].date+'T00:00:00'); const d2=new Date(a[i].date+'T00:00:00');
    const hours=(d2-d1)/36e5;
    if(Number.isFinite(hours) && hours>thresholdHours) issues.push(`S${a[i-1].n} → S${a[i].n}: ${Math.round(hours/24)} days`);
  }
  return issues;
}
function rtmsAdherenceIndex(p){
  const a=sessionDateArray(p);
  if(a.length<2) return a.length ? 100 : 0;
  let ok=0,total=0;
  for(let i=1;i<a.length;i++){
    const h=(new Date(a[i].date+'T00:00:00')-new Date(a[i-1].date+'T00:00:00'))/36e5;
    if(Number.isFinite(h)){ total++; if(h<=72) ok++; }
  }
  return total ? Math.round(ok/total*100) : 100;
}
function rmtTimelineMarkup(d, planned){
  const vals=[]; for(let n=1;n<=planned;n++){ const v=number(d.sessions?.[n]?.mt); if(v) vals.push({n,v}); }
  if(!vals.length) return '<div class="chart-empty-small">No RMT/MT values entered yet.</div>';
  const max=Math.max(...vals.map(x=>x.v), 1);
  return `<div class="rmt-timeline">${vals.map(x=>`<div class="rmt-bar-wrap"><div class="rmt-bar" style="height:${Math.max(8, x.v/max*70)}%"></div><span>S${x.n}</span><b>${x.v}%</b></div>`).join('')}</div>`;
}

function openRtmsDialog(patientId){
  const dlg = document.getElementById('rtmsDialog'); const form = document.getElementById('rtmsPatientForm');
  form.reset();
  form.elements.id.value = '';
  form.elements.startDate.value = todayISO();
  form.elements.plannedSessions.value = 6;
  if(form.elements.totalPayout) { form.elements.totalPayout.value=''; form.elements.totalPayout.dataset.manual='0'; }
  document.getElementById('rtmsDialogTitle').textContent = patientId ? 'Edit rTMS Patient' : 'New rTMS Patient';
  if(patientId){
    const p = state.rtmsPatients.find(x=>x.id===patientId);
    if(p){
      form.elements.id.value = p.id;
      form.elements.startDate.value = p.startDate || todayISO();
      form.elements.patientId.value = p.patientId;
      form.elements.patientName.value = p.patientName;
      if(form.elements.phone) form.elements.phone.value = p.phone || '';
      if(form.elements.email) form.elements.email.value = p.email || '';
      if(form.elements.age) form.elements.age.value = p.age || '';
      if(form.elements.genderAtBirth) form.elements.genderAtBirth.value = p.genderAtBirth || '';
      if(form.elements.referralSource){
        const known = REFERRAL_SOURCES.includes(p.referralSource || '') ? p.referralSource : (p.referralSource ? 'Others' : '');
        form.elements.referralSource.value = known;
        if(form.elements.referralOther) form.elements.referralOther.value = p.referralOther || (!known && p.referralSource ? p.referralSource : '');
      }
      form.elements.source.value = p.source;
      form.elements.courseFee.value = formatIndianNumberString(p.courseFee);
      form.elements.plannedSessions.value = p.plannedSessions || 6;
      if(form.elements.totalPayout){ form.elements.totalPayout.value = formatIndianNumberString(calculateRtmsPayoutForPatient(p)); form.elements.totalPayout.dataset.manual = p.payoutManual ? '1':'0'; }
      form.elements.notes.value = p.notes || '';
      fillRtmsClinicalForm(form, p);
    }
  } else {
    setupReferralFields(form);
    form.elements.source.value='own';
    form.elements.courseFee.value = formatIndianNumberString(rtmsDefaultCourseFee('own'));
    if(form.elements.totalPayout) form.elements.totalPayout.value = formatIndianNumberString(calculateRtmsDefaultPayout('own', form.elements.courseFee.value, number(form.elements.plannedSessions.value)||6));
    fillRtmsClinicalForm(form, {});
  }
  setupReferralFields(form);
  updateRtmsPatientDefaults();
  dlg.showModal();
}

function saveRtmsPatientFromForm(e){
  e.preventDefault();
  const f=e.currentTarget; const id=f.elements.id.value;
  const data = {
    startDate:f.elements.startDate.value,
    patientId:f.elements.patientId.value.trim(),
    patientName:f.elements.patientName.value.trim(),
    phone:f.elements.phone?.value.trim() || '',
    email:f.elements.email?.value.trim() || '',
    age:f.elements.age?.value.trim() || '',
    genderAtBirth:f.elements.genderAtBirth?.value || '',
    referralSource:f.elements.referralSource?.value || '',
    referralOther:f.elements.referralOther?.value.trim() || '',
    source:f.elements.source.value,
    courseFee:number(f.elements.courseFee.value),
    plannedSessions:number(f.elements.plannedSessions.value),
    totalPayout:number(f.elements.totalPayout?.value),
    payoutManual:f.elements.totalPayout?.dataset.manual === '1',
    notes:f.elements.notes.value.trim(),
    ...rtmsClinicalDataFromForm(f)
  };
  if(!data.totalPayout) data.totalPayout = calculateRtmsDefaultPayout(data.source, data.courseFee, data.plannedSessions);
  rememberPhone(data.patientId, data.patientName, data.phone, {email:data.email, age:data.age, genderAtBirth:data.genderAtBirth});
  if(id){
    const p=state.rtmsPatients.find(x=>x.id===id);
    Object.assign(p, data);
    if(!p.rootPatientKey) p.rootPatientKey = p.patientId;
    if(!p.courseNo) p.courseNo = 1;
    evaluateRtmsStatus(p);
  }
  else {
    data.rootPatientKey = data.patientId;
    data.courseNo = 1;
    state.rtmsPatients.push({id:uid('rtms'), status:'active', payoutDate:'', closedDate:'', installments:[], migrations:[], ...data});
  }
  saveState(); document.getElementById('rtmsDialog').close(); renderAll(); toast('rTMS patient saved');
}

function renderRtmsSelect(){
  const sel = document.querySelector('#rtmsForm select[name="rtmsPatient"]'); if(!sel) return;
  const current=sel.value;
  const active = state.rtmsPatients.filter(p=>p.status!=='closed' && totalSessions(p) < number(p.plannedSessions||6)).sort((a,b)=>a.patientName.localeCompare(b.patientName));
  const options = active.map(p=>{ const due=remainingAmount(p); const payTxt = due>0 ? `${money(due)} remaining` : 'settled; sessions continuing'; return `<option value="${p.id}">${p.patientId} — ${p.patientName} · Course #${p.courseNo||1} (${payTxt})</option>`; }).join('');
  sel.innerHTML = active.length ? `<option value="">Select rTMS patient...</option>${options}` : '<option value="">No open rTMS courses</option>';
  sel.value = active.some(p=>p.id===current) ? current : '';
  renderRtmsSessionGrid(); updateRtmsPreview();
}


const RTMS_SESSION_PARAM_FIELDS = [
  ['mt','RMT / MT %','number'],
  ['intensity','Intensity %','number'],
  ['duration','Duration (min)','number'],
  ['site','Site','text'],
  ['events','Notes','textarea']
];
function rtmsSessionParamDefaults(p, n){
  return {
    mt:'', intensity:'', duration:'', site:'', events:''
  };
}
function renderSessionParamControl(field, label, type, n, value){
  const key = `${n}.${field}`;
  const attr = `data-session-param="${escapeHtml(field)}" data-session="${n}"`;
  const v = escapeHtml(value ?? '');
  if(type === 'textarea') return `<label class="param-notes">${label}<textarea ${attr} rows="5" placeholder="Enter session notes / observations">${v}</textarea></label>`;
  if(type === 'select' && field === 'adverseSeverity') return `<label>${label}<select ${attr}><option value="">None</option>${['Mild','Moderate','Severe'].map(o=>`<option value="${escapeHtml(o)}" ${String(value||'')===o?'selected':''}>${escapeHtml(o)}</option>`).join('')}</select></label>`;
  const inputType = type === 'number' ? 'number' : (type === 'time' ? 'time' : 'text');
  const extra = type === 'number' ? ' step="0.1"' : '';
  const ph = field === 'site' ? 'e.g. Left DLPFC' : (field === 'events' ? 'Clinical notes / events' : '');
  return `<label>${label}<input ${attr} type="${inputType}" value="${v}" placeholder="${escapeHtml(ph)}"${extra}></label>`;
}
function normalizedSessionScales(d){
  const arr = Array.isArray(d?.scales) ? d.scales : [];
  const clean = arr.map(x=>({scale:String(x?.scale || x?.name || '').trim(), score:String(x?.score || '').trim()}));
  if(!clean.length){
    clean.push(
      {scale:'DASS-21 Depression', score:''},
      {scale:'DASS-21 Anxiety', score:''},
      {scale:'DASS-21 Stress', score:''},
      {scale:'HAMA', score:''},
      {scale:'DERS', score:''}
    );
  }
  return clean;
}
function isDassScaleName(name){
  const c = typeof canonicalScaleName === 'function' ? canonicalScaleName(name) : String(name||'');
  return ['DASS-21 Depression','DASS-21 Anxiety','DASS-21 Stress','DASS-21 Total Distress'].includes(c);
}
function renderRtmsScaleRow(sessionNo, row, idx, group='other'){
  return `<div class="session-scale-row" data-scale-row="${idx}" data-scale-group="${escapeHtml(group)}">
    <input data-session-scale-name="${sessionNo}" data-scale-index="${idx}" type="text" value="${escapeHtml(row.scale||'')}" placeholder="Scale, e.g. HAMA / DERS" list="rtmsScaleNameOptions">
    <input data-session-scale-score="${sessionNo}" data-scale-index="${idx}" type="text" value="${escapeHtml(row.score||'')}" placeholder="Score">
    <button type="button" class="secondary tiny remove-scale-btn" data-remove-scale="1" title="Remove this scale"><i class="ti ti-x"></i> Remove</button>
  </div>`;
}
function renderRtmsScaleBox(sessionNo, d){
  const rows = normalizedSessionScales(d);
  let dass = rows.filter(r=>isDassScaleName(r.scale));
  let other = rows.filter(r=>!isDassScaleName(r.scale));
  if(!dass.length && !rows.length){
    dass = [{scale:'DASS-21 Depression', score:''},{scale:'DASS-21 Anxiety', score:''},{scale:'DASS-21 Stress', score:''}];
  }
  const dassHtml = dass.map((r,i)=>renderRtmsScaleRow(sessionNo,r,i,'dass')).join('') || '<div class="scale-empty-note">No DASS-21 rows. Use Add DASS-21 to add them again.</div>';
  const otherHtml = other.map((r,i)=>renderRtmsScaleRow(sessionNo,r,i,'other')).join('') || '<div class="scale-empty-note">No other scales added.</div>';
  return `<div class="session-scale-box">
    <div class="session-scale-head"><span><i class="ti ti-chart-line"></i> Clinical scale scores</span><div class="scale-action-row"><button type="button" class="secondary tiny" data-add-scale="${sessionNo}"><i class="ti ti-plus"></i> Add scale</button><button type="button" class="secondary tiny" data-add-dass="${sessionNo}">Add DASS-21</button></div></div>
    <div class="scale-group-box dass-scale-group">
      <div class="scale-group-title"><i class="ti ti-chart-donut"></i> DASS-21 scores</div>
      <div class="session-scale-rows" data-scale-group-rows="dass">${dassHtml}</div>
      <div class="scale-help">Total Distress is calculated automatically from Depression + Anxiety + Stress.</div>
    </div>
    <div class="scale-group-box other-scale-group">
      <div class="scale-group-title"><i class="ti ti-activity"></i> Other scales</div>
      <div class="session-scale-rows" data-scale-group-rows="other">${otherHtml}</div>
    </div>
  </div>`;
}
function addScaleRowToCard(card, row={}, group='other'){
  const wrap = card?.querySelector(`.session-scale-rows[data-scale-group-rows="${group}"]`) || card?.querySelector('.session-scale-rows');
  if(!wrap) return;
  const sessionNo = card.dataset.sessionCard || '';
  wrap.querySelector('.scale-empty-note')?.remove();
  const idx = card.querySelectorAll('.session-scale-row').length;
  wrap.insertAdjacentHTML('beforeend', renderRtmsScaleRow(sessionNo, row, idx, group));
}
function bindScaleBoxButtons(box){
  box.querySelectorAll('[data-add-scale]').forEach(btn=>btn.addEventListener('click', e=>{
    const card = e.currentTarget.closest('.session-param-card');
    addScaleRowToCard(card, {}, 'other');
  }));
  box.querySelectorAll('[data-add-dass]').forEach(btn=>btn.addEventListener('click', e=>{
    const card = e.currentTarget.closest('.session-param-card');
    if(!card) return;
    const existing = [...card.querySelectorAll('[data-session-scale-name]')].map(x=>canonicalScaleName(x.value));
    if(!existing.includes('DASS-21 Depression')) addScaleRowToCard(card, {scale:'DASS-21 Depression', score:''}, 'dass');
    if(!existing.includes('DASS-21 Anxiety')) addScaleRowToCard(card, {scale:'DASS-21 Anxiety', score:''}, 'dass');
    if(!existing.includes('DASS-21 Stress')) addScaleRowToCard(card, {scale:'DASS-21 Stress', score:''}, 'dass');
  }));
  box.querySelectorAll('[data-remove-scale]').forEach(btn=>btn.addEventListener('click', e=>{
    const row = e.currentTarget.closest('.session-scale-row');
    const wrap = row?.parentElement;
    row?.remove();
    if(wrap && !wrap.querySelector('.session-scale-row')){
      wrap.innerHTML = wrap.dataset.scaleGroupRows === 'dass' ? '<div class="scale-empty-note">No DASS-21 rows. Use Add DASS-21 to add them again.</div>' : '<div class="scale-empty-note">No other scales added.</div>';
    }
  }));
}
function renderRtmsSessionDetails(containerId, selectedSet, patient, existingDetails){
  const box = document.getElementById(containerId); if(!box) return;
  const sessions = [...selectedSet].sort((a,b)=>a-b);
  if(!sessions.length){ box.classList.add('hidden'); box.innerHTML=''; return; }
  const details = existingDetails || {};
  box.classList.remove('hidden');
  box.innerHTML = `<div class="param-panel-head"><div><h3><i class="ti ti-adjustments"></i> Session-wise rTMS parameters</h3><p class="muted">Fill parameters individually for each selected session. These save with this log entry.</p></div><button type="button" class="secondary small" data-copy-last="${containerId}">Copy previous</button></div>` +
    sessions.map(n=>{
      const d = Object.assign(rtmsSessionParamDefaults(patient,n), details[n] || details[String(n)] || {});
      return `<div class="session-param-card" data-session-card="${n}"><div class="session-param-title"><span>Session ${n}</span><small>${patient?.patientName ? escapeHtml(patient.patientName) : ''}</small></div><div class="session-param-grid">${RTMS_SESSION_PARAM_FIELDS.map(([field,label,type])=>renderSessionParamControl(field,label,type,n,d[field])).join('')}</div>${renderRtmsScaleBox(n,d)}</div>`;
    }).join('');
  box.querySelector('[data-copy-last]')?.addEventListener('click',()=>copyPreviousRtmsSessionParams(containerId));
  bindScaleBoxButtons(box);
}
function getRtmsParamCardValues(card){
  const out={};
  if(!card) return out;
  RTMS_SESSION_PARAM_FIELDS.forEach(([field])=>{
    const el=card.querySelector(`[data-session-param="${field}"]`);
    out[field]=el ? (el.value || '') : '';
  });
  out.scales = [...card.querySelectorAll('.session-scale-row')].map(row=>({
    scale: row.querySelector('[data-session-scale-name]')?.value || '',
    score: row.querySelector('[data-session-scale-score]')?.value || ''
  })).filter(x=>String(x.scale||'').trim() || String(x.score||'').trim());
  return out;
}
function setRtmsParamCardValues(card, values, overwrite=true){
  if(!card || !values) return;
  RTMS_SESSION_PARAM_FIELDS.forEach(([field])=>{
    const el=card.querySelector(`[data-session-param="${field}"]`);
    if(!el) return;
    if(overwrite || !el.value) el.value = values[field] || '';
  });
  if(Array.isArray(values.scales)){
    card.querySelectorAll('.session-scale-rows').forEach(w=>{
      w.innerHTML = w.dataset.scaleGroupRows === 'dass' ? '<div class="scale-empty-note">No DASS-21 rows. Use Add DASS-21 to add them again.</div>' : '<div class="scale-empty-note">No other scales added.</div>';
    });
    values.scales.forEach(row=>addScaleRowToCard(card, row, isDassScaleName(row.scale || row.name) ? 'dass' : 'other'));
  }
}
function latestRtmsLoggedSessionParams(patient, beforeSession, excludeInstallmentId){
  if(!patient || !Array.isArray(patient.installments)) return null;
  const candidates=[];
  patient.installments.forEach(inst=>{
    if(excludeInstallmentId && inst.id===excludeInstallmentId) return;
    const details=inst.sessionDetails || {};
    Object.keys(details).forEach(k=>{
      const n=Number(k);
      if(!n || (beforeSession && n>=beforeSession)) return;
      const vals=details[k] || {};
      if(Object.values(vals).some(v=>String(v||'').trim())){
        candidates.push({n, date:inst.date||'', vals});
      }
    });
  });
  candidates.sort((a,b)=>a.n-b.n || String(a.date).localeCompare(String(b.date)));
  return candidates.length ? candidates[candidates.length-1].vals : null;
}
function copyPreviousRtmsSessionParams(containerId){
  const box=document.getElementById(containerId); if(!box) return;
  const cards=[...box.querySelectorAll('.session-param-card')];
  if(!cards.length) return toast('Select at least one session first');

  const firstSession=Number(cards[0].dataset.sessionCard || 0);
  let patient=null, excludeInstallmentId='';
  if(containerId==='rtmsEditSessionDetails'){
    const f=document.getElementById('rtmsInstallmentForm');
    patient=state.rtmsPatients.find(x=>x.id===f?.elements.patientId?.value);
    excludeInstallmentId=f?.elements.installmentId?.value || '';
  } else {
    const sel=document.querySelector('#rtmsForm select[name="rtmsPatient"]');
    patient=state.rtmsPatients.find(x=>x.id===sel?.value);
  }

  let source=latestRtmsLoggedSessionParams(patient, firstSession, excludeInstallmentId);
  let message='Copied parameters from the previous logged session';

  if(!source){
    source=getRtmsParamCardValues(cards[0]);
    if(!Object.values(source).some(v=>String(v||'').trim())){
      return toast('No previous rTMS parameters found to copy');
    }
    message='Copied parameters from the first selected session';
    cards.slice(1).forEach(card=>setRtmsParamCardValues(card, source, true));
  } else {
    cards.forEach(card=>setRtmsParamCardValues(card, source, true));
  }
  toast(message);
}
function collectRtmsSessionDetails(containerId){
  const box=document.getElementById(containerId); const out={}; if(!box) return out;
  box.querySelectorAll('[data-session-param]').forEach(el=>{
    const n=el.dataset.session; const k=el.dataset.sessionParam; if(!n||!k) return;
    if(!out[n]) out[n]={}; out[n][k]=el.value || '';
  });
  box.querySelectorAll('.session-param-card').forEach(card=>{
    const n=card.dataset.sessionCard; if(!n) return;
    if(!out[n]) out[n]={};
    const scales=[...card.querySelectorAll('.session-scale-row')].map(row=>({
      scale: row.querySelector('[data-session-scale-name]')?.value || '',
      score: row.querySelector('[data-session-scale-score]')?.value || ''
    })).filter(x=>String(x.scale||'').trim() || String(x.score||'').trim());
    out[n].scales = scales;
  });
  return out;
}
function rtmsSessionDetailsSummary(details, nums){
  if(!details || !nums || !nums.length) return '';
  const bits=[];
  nums.forEach(n=>{
    const d=details[n] || details[String(n)] || {};
    const small=[];
    if(d.site) small.push(d.site);
    if(d.mt) small.push(`RMT ${d.mt}%`);
    if(d.intensity) small.push(`Intensity ${d.intensity}%`);
    if(d.duration) small.push(`Duration ${d.duration} min`);
    const scales = Array.isArray(d.scales) ? d.scales.filter(x=>String(x.scale||'').trim() || String(x.score||'').trim()) : [];
    if(scales.length) small.push(`Scores: ${scales.map(x=>`${x.scale||'Scale'} ${x.score||''}`.trim()).join(', ')}`);
    if(d.events) small.push(`Notes: ${d.events}`);
    if(small.length) bits.push(`S${n}: ${small.join(' · ')}`);
  });
  return bits.join(' | ');
}

function renderRtmsSessionGrid(){
  const grid=document.getElementById('rtmsSessionGrid'); const sel=document.querySelector('#rtmsForm select[name="rtmsPatient"]'); if(!grid||!sel) return;
  selectedRtmsSessions.clear();
  const p=state.rtmsPatients.find(x=>x.id===sel.value);
  if(!p){ grid.innerHTML='<p class="muted">Select or add an open rTMS course.</p>'; renderRtmsSessionDetails('rtmsSessionDetails', selectedRtmsSessions, null, {}); return; }
  const done=doneSessionNumbers(p); const allotted=number(p.plannedSessions||6);
  grid.innerHTML = Array.from({length:Math.max(1, Math.min(12, allotted || 6))},(_,idx)=>{
    const n=idx+1, isDone=done.has(n), isDisabled=n>allotted;
    return `<button type="button" class="session-cell ${isDone?'done':''} ${isDisabled?'disabled':''}" data-session="${n}" ${isDone||isDisabled?'disabled':''}>${n}</button>`;
  }).join('');
  grid.querySelectorAll('.session-cell:not(.done):not(.disabled)').forEach(btn=>btn.addEventListener('click',()=>{
    const n=Number(btn.dataset.session);
    if(selectedRtmsSessions.has(n)){ selectedRtmsSessions.delete(n); btn.classList.remove('selected'); }
    else { selectedRtmsSessions.add(n); btn.classList.add('selected'); }
    updateRtmsPreview();
    renderRtmsSessionDetails('rtmsSessionDetails', selectedRtmsSessions, p, {});
  }));
  renderRtmsSessionDetails('rtmsSessionDetails', selectedRtmsSessions, p, {});
}

function updateRtmsPreview(){
  const f=document.getElementById('rtmsForm'); if(!f) return;
  const p=state.rtmsPatients.find(x=>x.id===f.elements.rtmsPatient.value); const out=document.getElementById('rtmsPreview');
  if(!p){ out.classList.remove('show'); return; }
  const amount=number(f.elements.amount.value), selected=[...selectedRtmsSessions].sort((a,b)=>a-b);
  out.textContent = `${selected.length ? `Sessions today: ${selected.join(', ')}` : 'No sessions selected'} · Payment today ${money(amount)} · My cut now ₹0 until full settlement · Total payout ${money(calculateRtmsPayoutForPatient(p))}`;
  out.classList.add('show');
}

function renderRtmsPage(){
  const list = document.getElementById('rtmsList'); if(!list) return;
  const q = (document.getElementById('rtmsSearch')?.value || '').toLowerCase(); const status = document.getElementById('rtmsStatusFilter')?.value || 'all';
  state.rtmsPatients.forEach(p=>{ if(!p.rootPatientKey) p.rootPatientKey=p.patientId; if(!p.courseNo) p.courseNo=1; if(!p.migrations) p.migrations=[]; if(!p.totalPayout) recalculateRtmsPayout(p,true); });
  let rows = state.rtmsPatients.filter(p => (status==='all'||p.status===status) && (`${p.patientId} ${p.patientName}`.toLowerCase().includes(q))).sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)) || number(b.courseNo||1)-number(a.courseNo||1));
  document.getElementById('rtmsCount').textContent = `${rows.length} of ${state.rtmsPatients.length} patients shown`;
  if(!rows.length){ list.innerHTML = '<div class="card muted">No rTMS patients found.</div>'; return; }
  list.innerHTML = rows.map(p=>renderRtmsCard(p)).join('');
}

function titleCase(v){ return String(v||'').replace(/_/g,' ').replace(/\b\w/g, c=>c.toUpperCase()); }

function renderRtmsCard(p){
  const collected=totalCollected(p), sessions=totalSessions(p), rem=remainingAmount(p), prog=rtmsProgress(p), payout=((p.status==='paid'||p.status==='closed') && typeof calculateRtmsBookedPayout==='function') ? calculateRtmsBookedPayout(p) : calculateRtmsPayoutForPatient(p);
  const danger = isRtmsDropoutRisk(p);
  const est = estimateRtmsCompletionDate(p);
  const lineage = rtmsCourseLineage(p);
  const courseNo = number(p.courseNo||1);
  const canRenew = p.status==='paid' || p.status==='closed';
  const canMigrate = p.status==='active' && (p.source==='clinic_jubilee' || p.source==='clinic_kukatpally');
  return `<div class="rtms-card compact-rtms-card">
    <div class="rtms-head"><div class="rtms-title-block"><h2><span class="field-prefix">Name:</span> ${escapeHtml(p.patientName)} <span class="patient-id-line"><span class="field-prefix">Patient ID:</span> ${escapeHtml(p.patientId || '—')}</span> <span class="badge course">Course #${courseNo}</span>${danger?'<span class="badge danger-pulse">No activity 7+ days</span>':''}</h2><div class="patient-phone-row">${phoneLinkHtml(p.phone, p.patientName) || '<span class="muted">No phone</span>'}</div><div class="badges"><span class="badge ${sourceClass(p.source)}">${sourceLabel(p.source)}</span><span class="badge ${p.status}">${titleCase(p.status)}</span><span class="badge rtms">${rtmsPayoutRuleLabel(p)}</span></div></div><div class="small-actions rtms-card-actions"><button title="Chart" onclick="openRtmsChart('${p.id}')"><i class="ti ti-clipboard"></i><span>Chart</span></button><button title="Progress graphs" onclick="openRtmsProgressDialog('${p.id}')"><i class="ti ti-chart-line"></i><span>Progress</span></button><button title="Edit patient" onclick="openRtmsDialog('${p.id}')"><i class="ti ti-pencil"></i><span>Edit</span></button>${canMigrate?`<button title="Move location" onclick="openRtmsMigration('${p.id}')"><i class="ti ti-map-pin"></i><span>Move</span></button>`:''}${p.status!=='closed' && totalSessions(p) < number(p.plannedSessions||6)?`<button title="Close early" onclick="closeRtmsEarly('${p.id}')"><i class="ti ti-user-x"></i><span>Close</span></button>`:''}${canRenew?`<button title="Renew course" onclick="renewRtmsCourse('${p.id}')"><i class="ti ti-refresh"></i><span>Renew</span></button>`:''}<button class="danger-btn" title="Delete patient" onclick="deleteRtmsPatient('${p.id}')"><i class="ti ti-trash"></i><span>Delete</span></button></div></div>
    <div class="progress"><span style="width:${prog}%"></span></div>
    <div class="mini-grid"><div class="mini"><label>Course Fee</label><b>${money(p.courseFee)}</b></div><div class="mini"><label>Collected</label><b>${money(collected)}</b></div><div class="mini"><label>Remaining</label><b>${money(rem)}</b></div><div class="mini"><label>Sessions</label><b>${sessions}/${p.plannedSessions}</b></div><div class="mini"><label>${p.status==='paid'||p.status==='closed'?'Booked Cut':'Total Payout'}</label><b>${money(payout)}</b></div></div>
    ${est?`<div class="estimate-panel"><h3>Estimated Completion</h3>Based on current visit frequency, expected completion around <b>${fmtDate(est)}</b>.</div>`:''}
    ${lineage.length?`<div class="lineage-panel"><h3>Previous Care Lineage</h3>${lineage.map(x=>`<div class="lineage-row"><span>Course #${x.courseNo||1}</span><span>${fmtDate(x.startDate)} → ${fmtDate(x.payoutDate||x.closedDate||lastRtmsActivityDate(x))}</span><b>${String(x.status).toUpperCase()}</b><b>${money(calculateRtmsPayoutForPatient(x))}</b></div>`).join('')}</div>`:''}
    ${(p.migrations||[]).length?`<div class="migration-panel"><h3>Location Migration Notes</h3>${p.migrations.slice().reverse().map(m=>`<div class="muted">${fmtDate(m.date)}: ${sourceLabel(m.from)} → ${sourceLabel(m.to)}. Completed ${m.completedSessions}, remaining ${m.remainingSessions}. ${escapeHtml(m.note||'')}</div>`).join('')}</div>`:''}
    ${(p.installments||[]).length?`<h3 class="muted">Payments / sessions</h3>${p.installments.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(i=>renderRtmsInstallmentRow(p,i)).join('')}`:'<p class="muted">No payments or sessions yet.</p>'}
  </div>`;
}

function renderRtmsInstallmentRow(p,i){
  const sessionText=(i.sessionNumbers||[]).length?`Sessions ${(i.sessionNumbers||[]).join(', ')}`:`${i.sessions||0} session(s)`;
  const src=i.sourceAtTime ? ` · ${sourceLabel(i.sourceAtTime)}` : '';
  const paramSummary = rtmsSessionDetailsSummary(i.sessionDetails, i.sessionNumbers||[]);
  return `<div class="inst"><div class="inst-main"><span>${fmtDate(i.date)}</span><b>${money(i.amount||0)}</b><span>${sessionText}${src}</span><span>${escapeHtml(i.notes||'')}</span>${paramSummary?`<small class="inst-param-summary">${escapeHtml(paramSummary)}</small>`:''}</div><div class="inst-actions"><button onclick="openRtmsInstallmentEditor('${p.id}','${i.id}')">Edit</button><button onclick="deleteRtmsInstallment('${p.id}','${i.id}')">Delete</button></div></div>`;
}

function closeRtmsEarly(id){
  const p=state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  historyUndoSnapshot = clone(state);
  p.status='closed';
  p.closedDate=todayISO();
  p.payoutDate=todayISO();
  p.closedPayout = typeof calculateRtmsBookedPayout === 'function' ? calculateRtmsBookedPayout(p) : calculateRtmsPayoutForPatient(p);
  saveState(); renderAll();
  if(typeof showUndoBar==='function') showUndoBar('rTMS course closed');
  const full = totalCollected(p) >= number(p.courseFee);
  toast(full ? 'rTMS course closed after full settlement.' : `rTMS course closed. Pro-rata payout booked: ${money(p.closedPayout)}.`);
}
async function deleteRtmsPatient(id){
  const p=state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  const ok = await confirmAction({
    title:'<i class="ti ti-alert-triangle"></i> Delete rTMS patient?',
    message:'This rTMS patient/course will be moved to Recycle Bin. You can restore it later if needed.',
    details:`${p.patientName || 'Patient'} · ${p.patientId || 'No ID'} · Course #${p.courseNo || 1}`,
    okText:'<i class="ti ti-trash"></i> Delete patient'
  });
  if(!ok) return;
  historyUndoSnapshot = clone(state);
  if(typeof recycleDeletedItem==='function') recycleDeletedItem('rtmsPatient', null, p);
  (p.installments||[]).forEach(inst=>removeRtmsSessionMirror(inst.instId || inst.id));
  state.rtmsPatients = state.rtmsPatients.filter(x=>x.id!==id);
  saveState(); renderAll();
  if(typeof showUndoBar==='function') showUndoBar('rTMS patient deleted');
  toast('rTMS patient deleted');
}
function saveRtmsEntry(e){
  e.preventDefault(); const f=e.currentTarget; const id=f.elements.rtmsPatient.value; const p=state.rtmsPatients.find(x=>x.id===id);
  if(!p) return toast('Please add/select an open rTMS course first');
  const amount=number(f.elements.amount.value), sessionNumbers=[...selectedRtmsSessions].sort((a,b)=>a-b);
  const sessionDetails = collectRtmsSessionDetails('rtmsSessionDetails');
  if(amount<=0 && sessionNumbers.length===0) return toast('Enter amount paid OR select sessions done');
  p.installments = p.installments || [];
  const inst = {id:uid('inst'), date:f.elements.date.value, amount, sessions:sessionNumbers.length, sessionNumbers, sessionDetails, sourceAtTime:p.source, notes:f.elements.notes.value.trim()};
  inst.instId = inst.id;
  p.installments.push(inst);
  syncRtmsInstallmentToSessions(p, inst);
  evaluateRtmsStatus(p, f.elements.date.value); saveState(); f.reset(); f.elements.date.value=todayISO(); if(f.elements.rtmsPatient) f.elements.rtmsPatient.value=''; selectedRtmsSessions.clear(); renderRtmsSessionDetails('rtmsSessionDetails', selectedRtmsSessions, null, {}); renderAll(); toast(p.status==='paid'?'Full settlement reached. rTMS payout booked in this month.':'rTMS entry saved');
}

function renewRtmsCourse(id){
  const p=state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  const key=p.rootPatientKey || p.patientId;
  const nextNo=Math.max(0,...state.rtmsPatients.filter(x=>(x.rootPatientKey||x.patientId)===key).map(x=>number(x.courseNo||1)))+1;
  const source=p.source;
  const courseFee=rtmsDefaultCourseFee(source);
  const plannedSessions=number(p.plannedSessions||6);
  const newP={id:uid('rtms'), rootPatientKey:key, courseNo:nextNo, status:'active', payoutDate:'', closedDate:'', installments:[], migrations:[], startDate:todayISO(), patientId:p.patientId, patientName:p.patientName, phone:p.phone||'', email:p.email||'', age:p.age||'', genderAtBirth:p.genderAtBirth||'', diagnosis:p.diagnosis||'', chiefComplaints:p.chiefComplaints||'', coWorkingDoctor:p.coWorkingDoctor||'', targetSite:p.targetSite||'', suggestedFrequency:p.suggestedFrequency||'', baselineRmt:p.baselineRmt||'', targetIntensity:p.targetIntensity||'', protocolPreset:p.protocolPreset||'', source, courseFee, plannedSessions, totalPayout:calculateRtmsDefaultPayout(source, courseFee, plannedSessions), payoutManual:false, notes:`Renewed from Course #${p.courseNo||1}`};
  state.rtmsPatients.push(newP); saveState(); renderAll(); toast(`Course #${nextNo} created`);
}

function openRtmsMigration(id){
  const p=state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  if(!(p.source==='clinic_jubilee'||p.source==='clinic_kukatpally')) return toast('Migration applies to Jubilee ↔ Kukatpally clinic courses only');
  const f=document.getElementById('rtmsMigrationForm'); f.reset(); f.elements.patientId.value=id; f.elements.date.value=todayISO(); f.elements.newSource.value=p.source==='clinic_jubilee'?'clinic_kukatpally':'clinic_jubilee';
  document.getElementById('rtmsMigrationSummary').textContent=`${p.patientName} · Course #${p.courseNo||1} · currently ${sourceLabel(p.source)}`;
  updateRtmsMigrationPreview(); document.getElementById('rtmsMigrationDialog').showModal();
}
function updateRtmsMigrationPreview(){
  const f=document.getElementById('rtmsMigrationForm'); if(!f) return;
  const p=state.rtmsPatients.find(x=>x.id===f.elements.patientId.value); if(!p) return;
  const done=totalSessions(p), remaining=Math.max(0, number(p.plannedSessions||6)-done), oldRate=rtmsPerSessionRate(p.source), newRate=rtmsPerSessionRate(f.elements.newSource.value);
  const oldEarned=done*oldRate, newRemaining=remaining*newRate, revised=oldEarned+newRemaining;
  document.getElementById('rtmsMigrationPreview').textContent=`Previous sessions stay at ${money(oldRate)}/session. Remaining ${remaining} session(s) will use ${money(newRate)}/session. Revised total payout: ${money(revised)}.`;
}
function saveRtmsMigration(e){
  e.preventDefault(); const f=e.currentTarget; const p=state.rtmsPatients.find(x=>x.id===f.elements.patientId.value); if(!p) return;
  const newSource=f.elements.newSource.value; if(newSource===p.source) return toast('Choose a different location');
  const done=totalSessions(p), remaining=Math.max(0, number(p.plannedSessions||6)-done), oldRate=rtmsPerSessionRate(p.source), newRate=rtmsPerSessionRate(newSource);
  const from=p.source;
  p.migrations=p.migrations||[];
  p.migrations.push({id:uid('mig'), date:f.elements.date.value, from, to:newSource, completedSessions:done, remainingSessions:remaining, oldRate, newRate, note:f.elements.note.value.trim()});
  p.source=newSource;
  p.totalPayout = done*oldRate + remaining*newRate;
  p.payoutManual = true;
  saveState(); document.getElementById('rtmsMigrationDialog').close(); renderAll(); toast('Location migration saved');
}

function openRtmsInstallmentEditor(patientId, installmentId){
  const p=state.rtmsPatients.find(x=>x.id===patientId); const inst=p?.installments?.find(x=>x.id===installmentId); if(!p||!inst) return;
  const f=document.getElementById('rtmsInstallmentForm'); f.reset(); selectedRtmsEditSessions=new Set(inst.sessionNumbers||[]);
  f.elements.patientId.value=patientId; f.elements.installmentId.value=installmentId; f.elements.date.value=inst.date||todayISO(); f.elements.amount.value=inst.amount||''; f.elements.notes.value=inst.notes||'';
  renderRtmsEditSessionGrid(p, installmentId); renderRtmsSessionDetails('rtmsEditSessionDetails', selectedRtmsEditSessions, p, inst.sessionDetails || {}); document.getElementById('rtmsInstallmentDialog').showModal();
}
function renderRtmsEditSessionGrid(p, installmentId){
  const grid=document.getElementById('rtmsEditSessionGrid'); if(!grid) return;
  const doneOther=doneSessionNumbers(p, installmentId); const allotted=number(p.plannedSessions||6);
  grid.innerHTML=Array.from({length:Math.max(1, Math.min(12, allotted || 6))},(_,idx)=>{
    const n=idx+1, isDone=doneOther.has(n), disabled=n>allotted, selected=selectedRtmsEditSessions.has(n);
    return `<button type="button" class="session-cell ${isDone?'done':''} ${disabled?'disabled':''} ${selected?'selected':''}" data-session="${n}" ${isDone||disabled?'disabled':''}>${n}</button>`;
  }).join('');
  grid.querySelectorAll('.session-cell:not(.done):not(.disabled)').forEach(btn=>btn.addEventListener('click',()=>{
    const n=Number(btn.dataset.session);
    if(selectedRtmsEditSessions.has(n)){ selectedRtmsEditSessions.delete(n); btn.classList.remove('selected'); }
    else { selectedRtmsEditSessions.add(n); btn.classList.add('selected'); }
    const p=state.rtmsPatients.find(x=>x.id===document.getElementById('rtmsInstallmentForm')?.elements.patientId.value);
    const inst=p?.installments?.find(x=>x.id===installmentId);
    renderRtmsSessionDetails('rtmsEditSessionDetails', selectedRtmsEditSessions, p, inst?.sessionDetails || {});
  }));
  const inst= p?.installments?.find(x=>x.id===installmentId);
  renderRtmsSessionDetails('rtmsEditSessionDetails', selectedRtmsEditSessions, p, inst?.sessionDetails || {});
}
function saveRtmsInstallmentEdit(e){
  e.preventDefault(); const f=e.currentTarget; const p=state.rtmsPatients.find(x=>x.id===f.elements.patientId.value); const inst=p?.installments?.find(x=>x.id===f.elements.installmentId.value); if(!p||!inst) return;
  inst.date=f.elements.date.value; inst.amount=number(f.elements.amount.value); inst.sessionNumbers=[...selectedRtmsEditSessions].sort((a,b)=>a-b); inst.sessions=inst.sessionNumbers.length; inst.sessionDetails=collectRtmsSessionDetails('rtmsEditSessionDetails'); inst.notes=f.elements.notes.value.trim(); inst.editedAt=new Date().toISOString(); inst.edited=true; if(!inst.instId) inst.instId=inst.id;
  syncRtmsInstallmentToSessions(p, inst);
  if(p.status==='paid' && totalCollected(p)<number(p.courseFee)){ p.status='active'; p.payoutDate=''; }
  evaluateRtmsStatus(p, inst.date); saveState(); document.getElementById('rtmsInstallmentDialog').close(); renderAll(); toast('rTMS entry updated');
}
async function deleteRtmsInstallment(patientId, installmentId){
  const p=state.rtmsPatients.find(x=>x.id===patientId); const inst=p?.installments?.find(x=>x.id===installmentId); if(!p||!inst) return;
  const sessions=(inst.sessionNumbers||[]).length ? `Session(s) ${(inst.sessionNumbers||[]).join(', ')}` : 'Payment only';
  const ok = await confirmAction({
    title:'<i class="ti ti-alert-triangle"></i> Delete rTMS entry?',
    message:'This rTMS payment/session entry will be moved to Recycle Bin. You can restore it later if needed.',
    details:`${p.patientName || 'Patient'} · ${fmtDate(inst.date)} · ${sessions} · ${money(inst.amount||0)}`,
    okText:'<i class="ti ti-trash"></i> Delete entry'
  });
  if(!ok) return;
  historyUndoSnapshot = clone(state);
  if(typeof recycleDeletedItem==='function') recycleDeletedItem('rtmsInstallment', null, {patientId:p.id, patientCode:p.patientId, patientName:p.patientName, installment:inst});
  removeRtmsSessionMirror(inst.instId || inst.id);
  p.installments=p.installments.filter(x=>x.id!==installmentId);
  evaluateRtmsStatus(p); saveState(); renderAll();
  if(typeof showUndoBar==='function') showUndoBar('rTMS entry deleted');
  toast('rTMS entry deleted');
}



/* rTMS Progress Graphs */
let currentRtmsProgressPatientId = '';
function canonicalScaleName(name){
  const raw = String(name||'').trim().replace(/\s+/g,' ');
  const low = raw.toLowerCase().replace(/[\s_\-]+/g,'');
  if(low.includes('dass21') && low.includes('depress')) return 'DASS-21 Depression';
  if(low.includes('dass21') && low.includes('anx')) return 'DASS-21 Anxiety';
  if(low.includes('dass21') && low.includes('stress')) return 'DASS-21 Stress';
  if(low.includes('dass21') && (low.includes('total') || low.includes('distress'))) return 'DASS-21 Total Distress';
  if(low === 'hama') return 'HAMA';
  if(low === 'ders') return 'DERS';
  return raw;
}
function dassComponentKey(scale){
  const s = canonicalScaleName(scale);
  if(s === 'DASS-21 Depression') return 'depression';
  if(s === 'DASS-21 Anxiety') return 'anxiety';
  if(s === 'DASS-21 Stress') return 'stress';
  return '';
}
function rtmsScaleDataset(patient){
  const map = {};
  const dassBySession = {};
  if(!patient || !Array.isArray(patient.installments)) return map;
  patient.installments.forEach(inst=>{
    const details = inst.sessionDetails || {};
    Object.keys(details).forEach(k=>{
      const sessionNo = Number(k);
      if(!sessionNo) return;
      const d = details[k] || {};
      const scales = Array.isArray(d.scales) ? d.scales : [];
      scales.forEach(s=>{
        const scale = canonicalScaleName(s.scale || s.name);
        const score = number(s.score);
        if(!scale || !isFinite(score)) return;
        if(!map[scale]) map[scale] = [];
        map[scale].push({session:sessionNo, score, date:inst.date||'', note:d.events||''});
        const comp = dassComponentKey(scale);
        if(comp){
          if(!dassBySession[sessionNo]) dassBySession[sessionNo] = {date:inst.date||'', note:d.events||''};
          dassBySession[sessionNo][comp] = score;
        }
      });
    });
  });
  Object.keys(dassBySession).forEach(k=>{
    const x = dassBySession[k];
    const vals = [x.depression, x.anxiety, x.stress].filter(v=>isFinite(v));
    if(vals.length >= 2){
      const total = vals.reduce((a,b)=>a+b,0);
      if(!map['DASS-21 Total Distress']) map['DASS-21 Total Distress'] = [];
      map['DASS-21 Total Distress'].push({session:Number(k), score:total, date:x.date||'', note:x.note||''});
    }
  });
  Object.keys(map).forEach(scale=>{
    map[scale].sort((a,b)=>a.session-b.session || String(a.date).localeCompare(String(b.date)));
    // keep latest value per session if duplicate entries exist
    const by = new Map();
    map[scale].forEach(x=>by.set(x.session, x));
    map[scale] = [...by.values()].sort((a,b)=>a.session-b.session);
  });
  return map;
}
function openRtmsProgressDialog(id){
  const p = state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  currentRtmsProgressPatientId = id;
  document.getElementById('rtmsProgressTitle').textContent = `rTMS Progress · ${p.patientName || ''}`;
  document.getElementById('rtmsProgressSub').textContent = `${p.patientId || ''} · Course #${p.courseNo||1}`;
  const sel = document.getElementById('rtmsProgressScaleSelect');
  if(sel) sel.innerHTML = '<option value="all">All available graphs</option>';
  document.getElementById('rtmsProgressDialog').showModal();
  renderRtmsProgressGraph();
}
function closeRtmsProgressDialog(){ document.getElementById('rtmsProgressDialog')?.close(); currentRtmsProgressPatientId=''; }
function graphColor(i){ return ['#0d3b35','#2a9d7f','#993556','#6252c9','#b5651d','#185fa5','#1e7a4a','#c0392b'][i%8]; }
function rtmsMultiProgressSvg(title, series, patient){
  const w=1120, h=420, padL=62, padR=28, padT=48, padB=64;
  const planned = Math.max(1, Math.min(12, number(patient?.plannedSessions||6)));
  const allRows = series.flatMap(s=>s.rows||[]);
  const maxY = Math.max(10, ...allRows.map(r=>number(r.score))) * 1.15;
  const minY = 0;
  const xFor = s => padL + ((Number(s)-1) / Math.max(1, planned-1)) * (w-padL-padR);
  const yFor = v => h-padB - ((Number(v)-minY)/(maxY-minY || 1)) * (h-padT-padB);
  const xTicks = Array.from({length:planned},(_,i)=>i+1).map(s=>`<g><line x1="${xFor(s)}" x2="${xFor(s)}" y1="${padT}" y2="${h-padB}" stroke="#eef5f2"/><text x="${xFor(s)}" y="${h-padB+24}" text-anchor="middle" font-size="12" fill="#4a6b62">S${s}</text></g>`).join('');
  const yTicks = Array.from({length:5},(_,i)=>Math.round((maxY/4)*i)).map(v=>`<g><line x1="${padL}" x2="${w-padR}" y1="${yFor(v)}" y2="${yFor(v)}" stroke="#e4f0ec"/><text x="${padL-10}" y="${yFor(v)+4}" text-anchor="end" font-size="11" fill="#4a6b62">${v}</text></g>`).join('');
  const lines = series.map((ser,i)=>{
    const color=graphColor(i);
    const rows=(ser.rows||[]).sort((a,b)=>a.session-b.session);
    const pts=rows.map(r=>`${xFor(r.session)},${yFor(r.score)}`).join(' ');
    const circles=rows.map(r=>`<g><circle cx="${xFor(r.session)}" cy="${yFor(r.score)}" r="4.5" fill="${color}"/><text x="${xFor(r.session)}" y="${yFor(r.score)-9}" text-anchor="middle" font-size="11" fill="#1a2e2b">${escapeHtml(String(r.score))}</text></g>`).join('');
    return `${rows.length>1?`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`:''}${circles}`;
  }).join('');
  const legend = series.map((ser,i)=>`<g transform="translate(${padL + (i%4)*245},${h-28 + Math.floor(i/4)*18})"><rect width="12" height="12" rx="3" fill="${graphColor(i)}"/><text x="18" y="10" font-size="12" fill="#4a6b62">${escapeHtml(ser.name)}</text></g>`).join('');
  return `<svg class="rtms-progress-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${escapeHtml(title)}">
    <rect width="${w}" height="${h}" rx="18" fill="#ffffff"/>
    <text x="${padL}" y="28" font-size="18" font-weight="700" fill="#0d3b35">${escapeHtml(title)}</text>
    <text x="${w-padR}" y="28" text-anchor="end" font-size="12" fill="#4a6b62">${escapeHtml(patient?.patientName||'')} · ${escapeHtml(patient?.patientId||'')}</text>
    ${yTicks}${xTicks}
    <line x1="${padL}" y1="${h-padB}" x2="${w-padR}" y2="${h-padB}" stroke="#bddbd4"/>
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h-padB}" stroke="#bddbd4"/>
    ${lines}
    <text x="${padL}" y="${h-45}" font-size="12" fill="#4a6b62">Session number</text>
    ${legend}
  </svg>`;
}
function progressRowsTable(series){
  const rows=[];
  series.forEach(ser=>(ser.rows||[]).forEach(r=>rows.push({scale:ser.name, ...r})));
  rows.sort((a,b)=>a.session-b.session || String(a.scale).localeCompare(String(b.scale)));
  if(!rows.length) return '';
  return `<table class="progress-table"><thead><tr><th>Session</th><th>Date</th><th>Scale</th><th>Score</th><th>Notes</th></tr></thead><tbody>${rows.map(r=>`<tr><td>Session ${r.session}</td><td>${fmtDate(r.date)}</td><td>${escapeHtml(r.scale)}</td><td>${escapeHtml(String(r.score))}</td><td>${escapeHtml(r.note||'')}</td></tr>`).join('')}</tbody></table>`;
}
function renderRtmsProgressGraph(){
  const p = state.rtmsPatients.find(x=>x.id===currentRtmsProgressPatientId); if(!p) return;
  const data = rtmsScaleDataset(p);
  const wrap = document.getElementById('rtmsProgressGraph');
  const table = document.getElementById('rtmsProgressTable');
  const dassNames = ['DASS-21 Depression','DASS-21 Anxiety','DASS-21 Stress','DASS-21 Total Distress'].filter(n=>data[n]?.length);
  const otherNames = Object.keys(data).filter(n=>!isDassScaleName(n) && data[n]?.length).sort((a,b)=>a.localeCompare(b));
  const dassSeries = dassNames.map(n=>({name:n, rows:data[n]}));
  const otherSeries = otherNames.map(n=>({name:n, rows:data[n]}));
  if(!dassSeries.length && !otherSeries.length){
    wrap.innerHTML = '<div class="empty"><i class="ti ti-chart-off"></i>No scale scores entered yet. Add DASS-21, HAMA, DERS, PHQ-9, HAM-D or other scores while logging rTMS sessions.</div>';
    table.innerHTML = '';
    return;
  }
  const parts=[];
  if(dassSeries.length){
    parts.push(`<section class="progress-chart-section" data-progress-section="dass"><div class="progress-section-head"><div><h3><i class="ti ti-chart-line"></i> DASS-21 progress</h3><p class="muted">Depression, Anxiety, Stress and Total Distress are shown together.</p></div><button type="button" class="secondary small" onclick="copyRtmsProgressGraph('dass')"><i class="ti ti-download"></i> Download DASS-21 JPG</button></div><div class="rtms-progress-graph wide">${rtmsMultiProgressSvg('DASS-21 progress', dassSeries, p)}</div></section>`);
  } else {
    parts.push(`<section class="progress-chart-section" data-progress-section="dass"><div class="progress-section-head"><div><h3><i class="ti ti-chart-line"></i> DASS-21 progress</h3><p class="muted">No DASS-21 scores entered yet for this course.</p></div></div><div class="empty compact-empty"><i class="ti ti-chart-off"></i>Add Depression, Anxiety and Stress scores while logging sessions to see the combined DASS-21 graph.</div></section>`);
  }
  if(otherSeries.length){
    parts.push(`<section class="progress-chart-section" data-progress-section="other"><div class="progress-section-head"><div><h3><i class="ti ti-chart-line"></i> Other scale progress</h3><p class="muted">All non-DASS-21 scales entered for this course.</p></div><button type="button" class="secondary small" onclick="copyRtmsProgressGraph('other')"><i class="ti ti-download"></i> Download other JPG</button></div><div class="rtms-progress-graph wide">${rtmsMultiProgressSvg('Other clinical scale progress', otherSeries, p)}</div></section>`);
  } else {
    parts.push(`<section class="progress-chart-section" data-progress-section="other"><div class="progress-section-head"><div><h3><i class="ti ti-chart-line"></i> Other scale progress</h3><p class="muted">No other scale scores entered yet.</p></div></div><div class="empty compact-empty"><i class="ti ti-chart-off"></i>Add HAMA, DERS, PHQ-9, HAM-D or other scores to view this graph.</div></section>`);
  }
  wrap.innerHTML = parts.join('');
  table.innerHTML = `<div class="progress-table-title">Recorded scale scores</div>${progressRowsTable([...dassSeries, ...otherSeries])}`;
}
async function copyRtmsProgressGraph(section){
  const scope = section ? document.querySelector(`[data-progress-section="${section}"]`) : document;
  const svg = scope ? scope.querySelector('.rtms-progress-svg') : null;
  if(!svg) return toast('No graph to download');
  const label = section === 'dass' ? 'dass-21-progress' : section === 'other' ? 'other-scale-progress' : 'rtms-progress-graph';
  try{
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const viewBox = (clone.getAttribute('viewBox') || '0 0 860 260').split(/\s+/).map(Number);
    const width = Math.max(1, viewBox[2] || 860);
    const height = Math.max(1, viewBox[3] || 260);
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const xml = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([xml], {type:'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(url);
        if(!blob) return toast('Could not create JPG');
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);
        a.download=`${label}.jpg`;
        document.body.appendChild(a);
        a.click();
        const href=a.href;
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(href),1000);
        toast(section === 'dass' ? 'DASS-21 graph downloaded as JPG' : section === 'other' ? 'Other scale graph downloaded as JPG' : 'Graph downloaded as JPG');
      }, 'image/jpeg', 0.94);
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Could not render graph as JPG'); };
    img.src = url;
  } catch(err){
    toast('Could not download graph as JPG');
  }
}

function printRtmsProgressGraph(){ window.print(); }

/* rTMS Treatment Chart */
let currentRtmsChartPatientId = '';
const CHART_ROWS = ['Time','Site of rTMS','rTMS Parameters','MT','Intensity','Frequency','ITI','Pulses Per Train','No. of Trains','Duration','Events'];
function getRtmsSessionDates(p){
  const map={};
  (p.installments||[]).forEach(inst=>{
    (inst.sessionNumbers||[]).forEach(n=>{ if(!map[n]) map[n]=inst.date; });
  });
  return map;
}
function defaultChartData(p){
  const sessionDates=getRtmsSessionDates(p); const planned=Math.max(1, Math.min(12, number(p.plannedSessions||6)));
  const sessions={};
  for(let n=1;n<=planned;n++) sessions[n]={date:sessionDates[n]||'', time:'', site:p.targetSite||'', params:p.protocolPreset||'', mt:'', intensity:'', frequency:p.suggestedFrequency||'', iti:'', pulses:'', trains:'', duration:'', waveform:'', pattern:'', tolerability:'', adverseTags:'', adverseSeverity:'', events:''};
  return {
    age:'', gender:'', treatmentPlan:p.protocolPreset||'', diagnosis:p.diagnosis||'', chiefComplaints:p.chiefComplaints||'', coWorkingDoctor:p.coWorkingDoctor||'',
    siteOfRtms:p.targetSite||'', suggestedFrequency:p.suggestedFrequency||'', baselineRmt:p.baselineRmt||'', targetIntensity:p.targetIntensity || (p.baselineRmt ? `${(number(p.baselineRmt)*1.2).toFixed(1)}%` : ''), briefHistory:'',
    safety:{metal:false,seizure:false,medChanges:false,cards:false},
    medications:[{drug:'',dose:'',adjustment:'',comments:''},{drug:'',dose:'',adjustment:'',comments:''},{drug:'',dose:'',adjustment:'',comments:''}],
    pharmacotherapy:[{date:'',change:'',reason:'',comments:''},{date:'',change:'',reason:'',comments:''},{date:'',change:'',reason:'',comments:''}],
    sessions,
    scales:[{name:'PHQ-9',s1:'',s3:'',s6:''},{name:'HAM-D',s1:'',s3:'',s6:''},{name:'GAD-7',s1:'',s3:'',s6:''},{name:'MADRS',s1:'',s3:'',s6:''}],
    rmtDrift:[{date:'',session:'',rmt:'',note:''},{date:'',session:'',rmt:'',note:''},{date:'',session:'',rmt:'',note:''}],
    noteToPhysician:'', furtherModalities:''
  };
}
function mergeChartData(p){
  const d=Object.assign(defaultChartData(p), p._chartData||{});
  d.safety=Object.assign({metal:false,seizure:false,medChanges:false,cards:false}, d.safety||{});
  d.medications = (d.medications||[]).concat([{drug:'',dose:'',adjustment:'',comments:''},{drug:'',dose:'',adjustment:'',comments:''},{drug:'',dose:'',adjustment:'',comments:''}]).slice(0,3);
  d.pharmacotherapy = (d.pharmacotherapy||[]).concat([{date:'',change:'',reason:'',comments:''},{date:'',change:'',reason:'',comments:''},{date:'',change:'',reason:'',comments:''}]).slice(0,3);
  d.scales = (d.scales||[]).concat([{name:'PHQ-9',s1:'',s3:'',s6:''},{name:'HAM-D',s1:'',s3:'',s6:''},{name:'GAD-7',s1:'',s3:'',s6:''},{name:'MADRS',s1:'',s3:'',s6:''}]).slice(0,4);
  d.rmtDrift = (d.rmtDrift||[]).concat([{date:'',session:'',rmt:'',note:''},{date:'',session:'',rmt:'',note:''},{date:'',session:'',rmt:'',note:''}]).slice(0,3);
  const sessionDates=getRtmsSessionDates(p); const planned=Math.max(1, Math.min(12, number(p.plannedSessions||6))); d.sessions=d.sessions||{};
  const loggedDetails={};
  (p.installments||[]).forEach(inst=>{
    Object.entries(inst.sessionDetails||{}).forEach(([n,val])=>{
      loggedDetails[n] = Object.assign(loggedDetails[n]||{}, val||{});
      if(loggedDetails[n].frequencyHz && !loggedDetails[n].frequency) loggedDetails[n].frequency = loggedDetails[n].frequencyHz;
    });
  });
  for(let n=1;n<=planned;n++){
    d.sessions[n]=Object.assign({date:sessionDates[n]||'', time:'', site:p.targetSite||'', params:p.protocolPreset||'', mt:'', intensity:'', frequency:p.suggestedFrequency||'', iti:'', pulses:'', trains:'', duration:'', waveform:'', pattern:'', tolerability:'', adverseTags:'', adverseSeverity:'', events:''}, loggedDetails[n]||loggedDetails[String(n)]||{}, d.sessions[n]||{});
    if(sessionDates[n] && (!d.sessions[n].date || !String(d.sessions[n].date).includes('-'))) d.sessions[n].date=sessionDates[n];
  }
  return d;
}
function openRtmsChart(id){
  const p=state.rtmsPatients.find(x=>x.id===id); if(!p) return;
  currentRtmsChartPatientId=id;
  document.getElementById('rtmsChartPatientLabel').textContent=` · ${p.patientName} · ${p.patientId} · Course #${p.courseNo||1}`;
  renderRtmsChartSheet(p);
  document.getElementById('rtmsChartOverlay').classList.remove('hidden');
}
function closeRtmsChart(){ document.getElementById('rtmsChartOverlay')?.classList.add('hidden'); currentRtmsChartPatientId=''; }
function chartInput(name, val, extra='') { return `<input data-chart-key="${name}" value="${escapeHtml(val||'')}" ${extra}>`; }
function chartTextarea(name, val, extra='') { return `<textarea data-chart-key="${name}" ${extra}>${escapeHtml(val||'')}</textarea>`; }
function chartCheckbox(name, checked){ return `<label class="chart-check"><input type="checkbox" data-chart-key="${name}" ${checked?'checked':''}> <span></span></label>`; }
function renderRtmsChartSheet(p){
  const d=mergeChartData(p); const planned=Math.max(1, Math.min(12, number(p.plannedSessions||6)));
  const site=d.siteOfRtms || p.targetSite || '';
  const gapIssues=rtmsGapIssues(p);
  const adherence=rtmsAdherenceIndex(p);
  const targetIntensity = d.targetIntensity || (d.baselineRmt ? `${(number(d.baselineRmt)*1.2).toFixed(1)}%` : '');
  const sessionKeys={ 'Session Date':'date', 'Time':'time', 'Site of rTMS':'site', 'rTMS Parameters':'params', 'Waveform':'waveform', 'Pattern':'pattern', 'MT / RMT %':'mt', 'Intensity':'intensity', 'Frequency':'frequency', 'ITI':'iti', 'Pulses Per Train':'pulses', 'No. of Trains':'trains', 'Duration':'duration', 'Tolerability 0–10':'tolerability', 'Adverse Event Tags':'adverseTags', 'Severity':'adverseSeverity', 'Events / Notes':'events' };
  const sessionTable=`<div class="chart-table-wrap"><table class="chart-table"><thead><tr><th>Parameter</th>${Array.from({length:planned},(_,i)=>`<th>Session ${i+1}</th>`).join('')}</tr></thead><tbody>${Object.entries(sessionKeys).map(([label,key])=>`<tr><td class="row-head">${label}</td>${Array.from({length:planned},(_,i)=>{const n=i+1; let val=d.sessions?.[n]?.[key]||''; const extra=key==='date'?'placeholder="dd-Mon-yyyy"':''; if(key==='date') val=fmtDate(val); return `<td>${['params','events','adverseTags'].includes(key)?chartTextarea(`sessions.${n}.${key}`,val):chartInput(`sessions.${n}.${key}`,val,extra)}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`;
  const gapMarkup = gapIssues.length ? `<div class="clinical-alert"><b>Inter-session interval flags:</b> ${gapIssues.map(escapeHtml).join(' · ')}</div>` : '<div class="clinical-ok">Inter-session interval monitor: no >72-hour gaps detected from logged session dates.</div>';
  document.getElementById('rtmsChartSheet').innerHTML=`
    <div class="chart-brand-head"><div><div class="chart-brand-title"><span>KARLA</span> Mind & Neuromodulation</div><div class="chart-brand-sub">rTMS Treatment Chart <span class="chart-pill">Course #${p.courseNo||1}</span></div></div><div class="chart-logo">VK</div></div>
    <div class="target-strip"><span>${rtmsSiteIcon(site)}</span><b>${escapeHtml(site || 'Target not set')}</b><small>${escapeHtml(d.suggestedFrequency || p.suggestedFrequency || 'Frequency not set')}</small><small>Adherence ${adherence}%</small></div>
    <div class="chart-section"><h3>Patient & Clinical Profile</h3><div class="chart-section-body chart-grid">
      <label class="chart-field">Patient Name${chartInput('patientName',p.patientName,'readonly')}</label>
      <label class="chart-field">MR No.${chartInput('mrNo',p.patientId,'readonly')}</label>
      <label class="chart-field">Age${chartInput('age',d.age,'placeholder="Age"')}</label>
      <label class="chart-field">Gender<select data-chart-key="gender"><option value=""></option><option ${d.gender==='Female'?'selected':''}>Female</option><option ${d.gender==='Male'?'selected':''}>Male</option><option ${d.gender==='Other'?'selected':''}>Other</option></select></label>
      <label class="chart-field">Diagnosis${chartTextarea('diagnosis',d.diagnosis || p.diagnosis)}</label>
      <label class="chart-field">Chief Complaints${chartTextarea('chiefComplaints',d.chiefComplaints || p.chiefComplaints)}</label>
      <label class="chart-field">Co-working Doctor${chartInput('coWorkingDoctor',d.coWorkingDoctor || p.coWorkingDoctor,'placeholder="Optional"')}</label>
      <label class="chart-field">Treatment Plan${chartTextarea('treatmentPlan',d.treatmentPlan || p.protocolPreset)}</label>
      <label class="chart-field">Site of rTMS${chartInput('siteOfRtms',site,'placeholder="e.g. Left DLPFC / Right DLPFC"')}</label>
      <label class="chart-field">Suggested Frequency${chartInput('suggestedFrequency',d.suggestedFrequency || p.suggestedFrequency,'placeholder="e.g. 10 Hz / 1 Hz / iTBS"')}</label>
      <label class="chart-field">Baseline RMT %${chartInput('baselineRmt',d.baselineRmt || p.baselineRmt,'type="number" step="0.1"')}</label>
      <label class="chart-field">Target Intensity${chartInput('targetIntensity',targetIntensity,'placeholder="Auto: 120% of RMT"')}</label>
      <label class="chart-field" style="grid-column:1/-1">Brief History${chartTextarea('briefHistory',d.briefHistory)}</label>
    </div></div>
    <div class="chart-section"><h3>Mandatory Safety Checklist</h3><div class="safety-grid">
      <label>${chartCheckbox('safety.metal',d.safety.metal)} No newly implanted ferromagnetic metal</label>
      <label>${chartCheckbox('safety.seizure',d.safety.seizure)} No history of unprovoked seizures / red flags reviewed</label>
      <label>${chartCheckbox('safety.medChanges',d.safety.medChanges)} Medication changes reviewed</label>
      <label>${chartCheckbox('safety.cards',d.safety.cards)} Magnetic cards / metal accessories removed</label>
    </div></div>
    <div class="chart-section"><h3>Medication & Pharmacotherapy Log</h3><div class="chart-table-wrap"><table class="chart-table"><thead><tr><th>Drug</th><th>Dose</th><th>Dose Adjustment</th><th>Comments</th></tr></thead><tbody>${d.medications.map((m,i)=>`<tr><td>${chartInput(`medications.${i}.drug`,m.drug)}</td><td>${chartInput(`medications.${i}.dose`,m.dose)}</td><td>${chartInput(`medications.${i}.adjustment`,m.adjustment)}</td><td>${chartInput(`medications.${i}.comments`,m.comments)}</td></tr>`).join('')}</tbody></table></div><div class="chart-table-wrap"><table class="chart-table"><thead><tr><th>Date</th><th>Medication Change</th><th>Reason</th><th>Comments</th></tr></thead><tbody>${d.pharmacotherapy.map((m,i)=>`<tr><td>${chartInput(`pharmacotherapy.${i}.date`,fmtDate(m.date),'placeholder="dd-Mon-yyyy"')}</td><td>${chartInput(`pharmacotherapy.${i}.change`,m.change)}</td><td>${chartInput(`pharmacotherapy.${i}.reason`,m.reason)}</td><td>${chartInput(`pharmacotherapy.${i}.comments`,m.comments)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="chart-section"><h3>Session Parameters & Pulse Vault</h3><div class="chart-section-body">${gapMarkup}${sessionTable}</div></div>
    <div class="chart-section"><h3>RMT Timeline & Adherence</h3><div class="chart-section-body"><div class="index-row"><div><b>${adherence}%</b><span>Treatment Adherence Reliability Index</span></div><div><b>${gapIssues.length}</b><span>Interval flags &gt;72h</span></div><div><b>${escapeHtml(targetIntensity || '—')}</b><span>Target intensity</span></div></div>${rmtTimelineMarkup(d, planned)}<div class="chart-table-wrap"><table class="chart-table"><thead><tr><th>Date</th><th>Session</th><th>RMT %</th><th>Re-map Note</th></tr></thead><tbody>${d.rmtDrift.map((r,i)=>`<tr><td>${chartInput(`rmtDrift.${i}.date`,fmtDate(r.date),'placeholder="dd-Mon-yyyy"')}</td><td>${chartInput(`rmtDrift.${i}.session`,r.session)}</td><td>${chartInput(`rmtDrift.${i}.rmt`,r.rmt)}</td><td>${chartInput(`rmtDrift.${i}.note`,r.note)}</td></tr>`).join('')}</tbody></table></div></div></div>
    <div class="chart-section"><h3>Clinical Outcome Scores</h3><div class="chart-table-wrap"><table class="chart-table"><thead><tr><th>Scale</th><th>Session 1 / Baseline</th><th>Session 3 / Midpoint</th><th>Session 6 / Endpoint</th></tr></thead><tbody>${d.scales.map((s,i)=>`<tr><td>${chartInput(`scales.${i}.name`,s.name)}</td><td>${chartInput(`scales.${i}.s1`,s.s1||s.pre||'')}</td><td>${chartInput(`scales.${i}.s3`,s.s3||'')}</td><td>${chartInput(`scales.${i}.s6`,s.s6||s.post||'')}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="chart-section"><h3>Physician Note & Further Modalities</h3><div class="chart-section-body chart-grid two"><label class="chart-field">Note to Primary Physician${chartTextarea('noteToPhysician',d.noteToPhysician)}</label><label class="chart-field">Further Modalities${chartTextarea('furtherModalities',d.furtherModalities)}</label></div></div>
    <div class="chart-signature"><div class="chart-autosave">Auto-saved to this rTMS patient card. Session dates are pre-filled from logged installments.</div><div class="sig-box">Dr. Vinya Konijeti<br><span class="muted">Neuromodulation Expert</span></div></div>
    <div class="chart-footer">KARLA Mind & Neuromodulation · 36 Jubilee Hills · Hyderabad</div>`;
  document.getElementById('rtmsChartSheet').querySelectorAll('[data-chart-key]').forEach(el=>el.addEventListener('input', saveRtmsChartData));
  document.getElementById('rtmsChartSheet').querySelectorAll('input[type="checkbox"][data-chart-key]').forEach(el=>el.addEventListener('change', saveRtmsChartData));
}
function setDeep(obj,path,value){ const parts=path.split('.'); let cur=obj; for(let i=0;i<parts.length-1;i++){ const k=parts[i]; if(cur[k]==null) cur[k]=isNaN(Number(parts[i+1]))?{}:[]; cur=cur[k]; } cur[parts[parts.length-1]]=value; }
function saveRtmsChartData(){
  const p=state.rtmsPatients.find(x=>x.id===currentRtmsChartPatientId); if(!p) return;
  const d=mergeChartData(p);
  document.getElementById('rtmsChartSheet').querySelectorAll('[data-chart-key]').forEach(el=>{
    const key=el.dataset.chartKey; if(['patientName','mrNo'].includes(key)) return; setDeep(d,key,el.type==='checkbox' ? el.checked : (el.value||''));
  });
  p._chartData=d; saveState();
}
function printRtmsChart(){ saveRtmsChartData(); window.print(); }
