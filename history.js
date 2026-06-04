function fillHistoryMonths(){
  const sel=document.getElementById('historyMonth');
  if(!sel) return;
  // History should not look empty just because the current month has no entries.
  // Default to All months; preserve the user's chosen month once they change it.
  const prev = sel.dataset.userTouched === '1' ? (sel.value || 'all') : 'all';
  const months=distinctMonths();
  sel.innerHTML = '<option value="all">All months</option>' + months.map(m=>`<option value="${m}">${formatMonth(m)}</option>`).join('');
  sel.value = (prev==='all' || months.includes(prev)) ? prev : 'all';
}
function renderHistory(){
  const list=document.getElementById('historyList');
  try{
    fillHistoryMonths();
    const monthEl=document.getElementById('historyMonth'), typeEl=document.getElementById('historyType'), searchEl=document.getElementById('historySearch');
    const month=monthEl?.value || 'all', type=typeEl?.value || 'all', q=(searchEl?.value||'').toLowerCase();
    let allItems = [];
    try { allItems = allHistoryItems(); } catch(err) { allItems = safeAllHistoryItems(); }
    let items=allItems.filter(x=>{
      const typeOk = type==='all' || (type==='rtms' ? (x.historyType==='rtms'||x.historyType==='rtmsPayout') : x.historyType===type);
      const searchOk = (`${x.patientId||''} ${x.patientName||''} ${x.phone||''}`.toLowerCase().includes(q));
      return (month==='all'||monthKey(x.sortDate)===month) && typeOk && searchOk;
    });
    renderHistoryCharts(items, month);
    if(!list) return;
    if(!items.length){
      const hasAny = allItems.length > 0;
      list.innerHTML=`<div class="card muted">${hasAny ? 'No history entries match the selected filters.' : 'No history entries found yet.'}${hasAny && month!=='all' ? ' <button class="btn sm" type="button" onclick="document.getElementById(\'historyMonth\').value=\'all\'; renderHistory();">Show all months</button>' : ''}</div>`;
      return;
    }
    const groups={};
    items.forEach(i=>{ const d=i.sortDate || i.date || todayISO(); (groups[d] ||= []).push(i); });
    list.innerHTML = Object.keys(groups).sort().reverse().map(d=>`<div class="history-day"><h3>${fmtDate(d)}</h3>${groups[d].sort((a,b)=>String(b.id).localeCompare(String(a.id))).map(renderHistoryEntry).join('')}</div>`).join('');
  } catch(err){
    if(list) list.innerHTML='<div class="card audit-box red"><div class="audit-summary">History could not load</div><div class="audit-details"><div class="audit-detail-line">A data entry had an unexpected format. Backup your data and share the file back for repair if this persists.</div></div></div>';
  }
}
function safeAllHistoryItems(){
  const items=[];
  (state.counseling||[]).forEach(e=>items.push({...e,historyType:'counseling',sortDate:e.date,displayAmount:e.amount,displayPayout:e.payout}));
  (state.consultations||[]).forEach(e=>items.push({...e,historyType:'consultation',sortDate:e.date,displayAmount:e.amount,displayPayout:e.payout}));
  (state.miscellaneous||[]).forEach(e=>items.push({...e,historyType:'misc',sortDate:e.date,displayAmount:e.amount,displayPayout:e.payout}));
  (state.rtmsPatients||[]).forEach(p=>{
    (p.installments||[]).forEach(inst=>items.push({
      ...inst,id:inst.instId||inst.id,parentId:p.id,historyType:'rtms',sortDate:inst.date,date:inst.date,patientId:p.patientId,patientName:p.patientName,phone:p.phone||'',source:inst.sourceAtTime||p.source,referralSource:p.referralSource||'',referralOther:p.referralOther||'',displayAmount:number(inst.amount),displayPayout:0
    }));
    if(p.payoutDate && (p.status==='paid'||p.status==='closed')){
      const paid=typeof totalCollected==='function'?totalCollected(p):0; const fee=number(p.courseFee); const payout=typeof calculateRtmsBookedPayout==='function'?calculateRtmsBookedPayout(p):number(p.totalPayout);
      items.push({id:`payout_${p.id}`,parentId:p.id,historyType:'rtmsPayout',sortDate:p.payoutDate,date:p.payoutDate,patientId:p.patientId,patientName:p.patientName,phone:p.phone||'',source:p.source,amount:Math.min(paid,fee)||paid,sessions:typeof totalSessions==='function'?totalSessions(p):0,notes:p.status==='closed'?'Early closure pro-rata payout':'Full course settlement',displayAmount:Math.min(paid,fee)||paid,displayPayout:payout});
    }
  });
  return items.sort((a,b)=>String(b.sortDate).localeCompare(String(a.sortDate)) || String(b.id).localeCompare(String(a.id)));
}
function historyTypeBadge(i){
  if(i.historyType==='counseling') return `<span class="badge counseling">Counseling</span>`;
  if(i.historyType==='consultation') return `<span class="badge consultation">Consultation</span>`;
  if(i.historyType==='misc') return `<span class="badge misc">Miscellaneous</span>`;
  if(i.historyType==='rtmsPayout') return `<span class="badge paid">rTMS Full Settlement</span>`;
  return `<span class="badge rtms">rTMS Payment</span>`;
}
function renderHistoryEntry(i){
  const typeBadge = historyTypeBadge(i);
  let detail='';
  if(i.historyType==='counseling') detail = `${sessionLabel(i.sessionType)} · ${sourceLabel(i.source)} · ${(i.participants||[]).length} participant(s)`;
  else if(i.historyType==='consultation') detail = 'Consultation · Own Patient only';
  else if(i.historyType==='misc') detail = miscLabel(i.category,i.otherText);
  else if(i.historyType==='rtmsPayout') detail = `Course completed/settled · ${sourceLabel(i.source)} · ${i.sessions||0} session(s)`;
  else detail = `${(i.sessionNumbers||[]).length ? 'Sessions '+i.sessionNumbers.join(', ') : (i.sessions||0)+' session(s)'} · ${sourceLabel(i.source)} · My cut ₹0 until settlement`;
  const phoneLine = phoneLinkHtml(i.phone, i.patientName);
  const editBtn = i.historyType==='rtmsPayout' ? '' : `<button onclick="openEditEntry('${i.historyType}','${i.id}','${i.parentId||''}')">Edit</button>`;
  return `<div class="entry history-entry history-type-${i.historyType}"><div><div class="name"><span class="field-prefix">Name:</span> ${escapeHtml(i.patientName||'-')} <span class="history-pid"><span class="field-prefix">Patient ID:</span> ${escapeHtml(i.patientId||'—')}</span> ${typeBadge} ${i.edited?'<span class="badge active">Edited</span>':''}</div><div class="meta">${phoneLine ? phoneLine + ' · ' : ''}${detail}${i.referralSource?' · Referral: '+escapeHtml(referralLabel(i.referralSource,i.referralOther)):''}${i.notes?' · '+escapeHtml(i.notes):''}</div></div><div class="amount"><b>${money(i.displayAmount)}</b><span>My cut ${money(i.displayPayout)}</span></div><div class="small-actions history-actions">${editBtn}<button class="danger-btn" onclick="deleteHistoryEntry('${i.historyType}','${i.id}','${i.parentId||''}')">Delete</button></div></div>`;
}
function renderHistoryCharts(items, month){
  const el=document.getElementById('historyCharts'); if(!el) return;
  const total=items.reduce((s,i)=>s+number(i.displayAmount),0), cut=items.reduce((s,i)=>s+number(i.displayPayout),0);
  const byType={}; items.forEach(i=>{ const k=i.historyType==='counseling' ? sessionLabel(i.sessionType)+' '+sourceLabel(i.source) : i.historyType==='consultation'?'Consultation':i.historyType==='misc'?'Miscellaneous':i.historyType==='rtmsPayout'?'rTMS Full Settlement':'rTMS Payment'; byType[k]=(byType[k]||0)+number(i.displayAmount); });
  const max=Math.max(...Object.values(byType),1);
  el.innerHTML=`<h2>${month==='all'?'All Months':formatMonth(month)} Visual Summary</h2><div class="metric-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px"><div class="mini"><label>Entries</label><b>${items.length}</b></div><div class="mini"><label>Billed</label><b>${money(total)}</b></div><div class="mini"><label>My Cut</label><b>${money(cut)}</b></div></div><div class="chart-bars">${Object.entries(byType).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="chart-row"><span>${k}</span><div class="chart-track"><span style="width:${(v/max)*100}%"></span></div><b>${money(v)}</b></div>`).join('') || '<p class="muted">No chart data.</p>'}</div>`;
}
function editParticipantRows(participants){
  const rows=(participants&&participants.length?participants:[{id:'',name:'',phone:'',email:'',age:'',genderAtBirth:''}]);
  return `<div class="participant-section"><div class="participant-header"><h3>Participants</h3></div>${rows.map((p,idx)=>`<div class="participant-row"><div class="participant-title">${idx===0?'Primary':`Participant ${idx+1}`}</div><input data-edit-pid placeholder="ID" value="${escapeAttr(p.id||'')}"><input data-edit-pname placeholder="Name" value="${escapeAttr(p.name||'')}"><input data-edit-phone placeholder="Phone" value="${escapeAttr(p.phone||'')}"><input data-edit-email type="email" placeholder="Email" value="${escapeAttr(p.email||'')}"><input data-edit-age type="number" min="0" max="120" step="1" placeholder="Age" value="${escapeAttr(p.age||'')}"><select data-edit-gender><option value="" ${!p.genderAtBirth?'selected':''}>Gender at birth</option>${['Female','Male','Intersex','Other/Unknown'].map(g=>`<option value="${g}" ${String(p.genderAtBirth||'')===g?'selected':''}>${g}</option>`).join('')}</select></div>`).join('')}</div>`;
}
function getEditParticipants(){ return [...document.querySelectorAll('#editForm .participant-row')].map(r=>({id:r.querySelector('[data-edit-pid]').value.trim(), name:r.querySelector('[data-edit-pname]').value.trim(), phone:r.querySelector('[data-edit-phone]').value.trim(), email:r.querySelector('[data-edit-email]')?.value.trim()||'', age:r.querySelector('[data-edit-age]')?.value.trim()||'', genderAtBirth:r.querySelector('[data-edit-gender]')?.value||''})).filter(p=>p.id||p.name||p.phone||p.email||p.age||p.genderAtBirth); }
function openEditEntry(kind,id,parentId){
  const form=document.getElementById('editForm'); let html='';
  if(kind==='counseling'){
    const e=state.counseling.find(x=>x.id===id); if(!e) return;
    html=`<h2>Edit Counseling</h2><input name="kind" type="hidden" value="counseling"><input name="id" type="hidden" value="${id}"><div class="form-grid"><label>Date<input name="date" type="date" value="${e.date}" required></label><label>Subtype<select name="subtype"><option value="individual_own" ${e.subtype==='individual_own'?'selected':''}>Individual — Own Patient</option><option value="individual_clinic" ${e.subtype==='individual_clinic'?'selected':''}>Individual — Clinic Patient</option><option value="couples_own" ${e.subtype==='couples_own'?'selected':''}>Couples — Own Patient</option><option value="couples_clinic" ${e.subtype==='couples_clinic'?'selected':''}>Couples — Clinic Patient</option><option value="family_own" ${e.subtype==='family_own'?'selected':''}>Family — Own Patient</option><option value="family_clinic" ${e.subtype==='family_clinic'?'selected':''}>Family — Clinic Patient</option></select></label><label>Billed ₹<input name="amount" type="number" value="${e.amount}" required></label><label>Cut %<input name="cutPercent" type="number" min="0" max="100" step="0.01" value="${e.cutPercent ?? counselingCutForSubtype(e.subtype)}" required></label><label>My Payout ₹<input name="payout" type="number" value="${e.payout ?? Math.round(number(e.amount)*number(e.cutPercent ?? counselingCutForSubtype(e.subtype))/100)}" required></label></div>${editParticipantRows(e.participants)}<label>Notes<textarea name="notes">${e.notes||''}</textarea></label>`;
  } else if(kind==='consultation'){
    const e=(state.consultations||[]).find(x=>x.id===id); if(!e) return;
    html=`<h2>Edit Consultation</h2><input name="kind" type="hidden" value="consultation"><input name="id" type="hidden" value="${id}"><div class="form-grid"><label>Date<input name="date" type="date" value="${e.date}" required></label><label>Patient ID<input name="patientId" value="${e.patientId||''}"></label><label>Name<input name="patientName" value="${e.patientName||''}" required></label><label>Phone<input name="phone" value="${e.phone||''}"></label><label>Email<input name="email" type="email" value="${e.email||''}"></label><label>Age<input name="age" type="number" min="0" max="120" step="1" value="${e.age||''}"></label><label>Gender at Birth<select name="genderAtBirth"><option value="" ${!e.genderAtBirth?'selected':''}>Optional</option>${['Female','Male','Intersex','Other/Unknown'].map(g=>`<option value="${g}" ${String(e.genderAtBirth||'')===g?'selected':''}>${g}</option>`).join('')}</select></label><label>Billed ₹<input name="amount" type="number" value="${e.amount||0}" required></label><label>Cut %<input name="cutPercent" type="number" min="0" max="100" step="0.01" value="${e.cutPercent ?? (e.amount ? (number(e.payout)/number(e.amount)*100) : getCutForConsultation())}" required></label><label>My Payout ₹<input name="payout" type="number" value="${e.payout||0}" required></label></div><label>Notes<textarea name="notes">${e.notes||''}</textarea></label>`;
  } else if(kind==='misc'){
    const e=(state.miscellaneous||[]).find(x=>x.id===id); if(!e) return;
    html=`<h2>Edit Miscellaneous</h2><input name="kind" type="hidden" value="misc"><input name="id" type="hidden" value="${id}"><div class="form-grid"><label>Date<input name="date" type="date" value="${e.date}" required></label><label>Category<select name="category"><option value="first_visit" ${e.category==='first_visit'?'selected':''}>1st Visit</option><option value="online_session" ${e.category==='online_session'?'selected':''}>Online Session</option><option value="intern_training" ${e.category==='intern_training'?'selected':''}>Intern Training</option><option value="other" ${e.category==='other'?'selected':''}>Other</option></select></label><label>Other<input name="otherText" value="${e.otherText||''}"></label><label>ID<input name="patientId" value="${e.patientId||''}"></label><label>Name<input name="patientName" value="${e.patientName||''}"></label><label>Phone<input name="phone" value="${e.phone||''}"></label><label>Email<input name="email" type="email" value="${e.email||''}"></label><label>Age<input name="age" type="number" min="0" max="120" step="1" value="${e.age||''}"></label><label>Gender at Birth<select name="genderAtBirth"><option value="" ${!e.genderAtBirth?'selected':''}>Optional</option>${['Female','Male','Intersex','Other/Unknown'].map(g=>`<option value="${g}" ${String(e.genderAtBirth||'')===g?'selected':''}>${g}</option>`).join('')}</select></label><label>Billed ₹<input name="amount" type="number" value="${e.amount||0}" required></label><label>Cut %<input name="cutPercent" type="number" min="0" max="100" step="0.01" value="${e.cutPercent ?? (e.amount ? (number(e.payout)/number(e.amount)*100) : getCutForMisc(e.category))}" required></label><label>My Payout ₹<input name="payout" type="number" value="${e.payout||0}" required></label></div><label>Notes<textarea name="notes">${e.notes||''}</textarea></label>`;
  } else {
    const p=state.rtmsPatients.find(x=>x.id===parentId); const inst=p?.installments?.find(x=>x.id===id); if(!p||!inst) return;
    html=`<h2>Edit rTMS Entry</h2><input name="kind" type="hidden" value="rtms"><input name="id" type="hidden" value="${id}"><input name="parentId" type="hidden" value="${parentId}"><div class="form-grid"><label>Date<input name="date" type="date" value="${inst.date}" required></label><label>Amount ₹<input name="amount" type="number" value="${inst.amount||0}"></label><label>Session numbers<input name="sessionNumbers" value="${(inst.sessionNumbers||[]).join(', ')}" placeholder="e.g. 1,2,3"></label></div><label>Notes<textarea name="notes">${inst.notes||''}</textarea></label>`;
  }
  form.innerHTML = html + '<div class="button-row"><button type="button" class="secondary" onclick="document.getElementById(\'editDialog\').close()">Cancel</button><button class="primary" type="submit">Save Changes</button></div>';
  attachBillingCalculator(form);
  wireParticipantPhoneAutofill(form);
  if(form.elements.patientId) attachPhoneAutofill(form.elements.patientId, form.elements.patientName, form.elements.phone);
  document.getElementById('editDialog').showModal();
}
function saveEditEntry(e){
  e.preventDefault(); const f=e.currentTarget; const kind=f.elements.kind.value;
  if(kind==='counseling'){
    const item=state.counseling.find(x=>x.id===f.elements.id.value); if(!item) return;
    const {sessionType,source}=parseSubtype(f.elements.subtype.value); const participants=getEditParticipants(); const primary=participantPrimary(participants);
    runBillingCalculator(f, 'cutPercent');
    participants.forEach(p=>rememberPhone(p.id, p.name, p.phone, {email:p.email, age:p.age, genderAtBirth:p.genderAtBirth}));
    Object.assign(item,{date:f.elements.date.value, subtype:f.elements.subtype.value, sessionType, source, patientId:primary.id, patientName:primary.name, phone:primary.phone, email:primary.email||'', age:primary.age||'', genderAtBirth:primary.genderAtBirth||'', participants, amount:number(f.elements.amount.value), cutPercent:number(f.elements.cutPercent.value), payout:number(f.elements.payout.value), notes:f.elements.notes.value.trim(), edited:true});
  } else if(kind==='consultation'){
    const item=state.consultations.find(x=>x.id===f.elements.id.value); if(!item) return;
    runBillingCalculator(f, 'cutPercent');
    rememberPhone(f.elements.patientId.value, f.elements.patientName.value, f.elements.phone.value, {email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||''});
    Object.assign(item,{date:f.elements.date.value, patientId:f.elements.patientId.value.trim(), patientName:f.elements.patientName.value.trim(), phone:f.elements.phone.value.trim(), email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||'', amount:number(f.elements.amount.value), cutPercent:number(f.elements.cutPercent.value), payout:number(f.elements.payout.value), notes:f.elements.notes.value.trim(), edited:true});
  } else if(kind==='misc'){
    const item=state.miscellaneous.find(x=>x.id===f.elements.id.value); if(!item) return;
    runBillingCalculator(f, 'cutPercent');
    const nm=f.elements.patientName.value.trim()||miscLabel(f.elements.category.value,f.elements.otherText.value); rememberPhone(f.elements.patientId.value, nm, f.elements.phone.value, {email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||''});
    Object.assign(item,{date:f.elements.date.value, category:f.elements.category.value, otherText:f.elements.otherText.value.trim(), patientId:f.elements.patientId.value.trim(), patientName:nm, phone:f.elements.phone.value.trim(), email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||'', amount:number(f.elements.amount.value), cutPercent:number(f.elements.cutPercent.value), payout:number(f.elements.payout.value), notes:f.elements.notes.value.trim(), edited:true});
  } else {
    const p=state.rtmsPatients.find(x=>x.id===f.elements.parentId.value); const inst=p?.installments?.find(x=>x.id===f.elements.id.value); if(!p||!inst) return;
    const nums=String(f.elements.sessionNumbers.value||'').split(',').map(x=>Number(x.trim())).filter(n=>Number.isFinite(n)&&n>0&&n<=number(p?.plannedSessions||12));
    Object.assign(inst,{date:f.elements.date.value, amount:number(f.elements.amount.value), sessions:nums.length, sessionNumbers:[...new Set(nums)].sort((a,b)=>a-b), notes:f.elements.notes.value.trim(), edited:true, editedAt:new Date().toISOString()}); if(!inst.instId) inst.instId=inst.id; syncRtmsInstallmentToSessions(p, inst); evaluateRtmsStatus(p, inst.date);
  }
  saveState(); document.getElementById('editDialog').close(); renderAll(); toast('Entry updated');
}


/* Permanent Recycle Bin */
function recycleLabelForItem(kind, payload){
  try{
    if(kind==='counseling') return `Counseling · ${payload.patientName||'Unknown'} · ${fmtDate(payload.date)}`;
    if(kind==='consultation') return `Consultation · ${payload.patientName||'Unknown'} · ${fmtDate(payload.date)}`;
    if(kind==='misc') return `Miscellaneous · ${payload.patientName||payload.otherText||'Entry'} · ${fmtDate(payload.date)}`;
    if(kind==='rtmsInstallment') return `rTMS payment/session · ${payload.patientName||'Patient'} · ${fmtDate(payload.installment?.date||payload.date)}`;
    if(kind==='rtmsPatient') return `rTMS patient/course · ${payload.patientName||payload.patientId||'Patient'}`;
    if(kind==='rtmsSettlement') return `rTMS settlement status · ${payload.patientName||payload.patientId||'Patient'}`;
    if(kind==='fullBackup') return 'Full workspace snapshot before clear-all';
  }catch(e){}
  return 'Deleted item';
}
function recycleDeletedItem(kind, label, payload){
  state.recycleBin = Array.isArray(state.recycleBin) ? state.recycleBin : [];
  state.recycleBin.unshift({
    id: uid('bin'),
    kind,
    label: label || recycleLabelForItem(kind, payload),
    deletedAt: new Date().toISOString(),
    payload: clone(payload || {})
  });
  // Keep the recycle bin from growing endlessly; recent 300 deleted items are enough for practical use.
  state.recycleBin = state.recycleBin.slice(0,300);
}
function renderRecycleBin(){
  const el=document.getElementById('recycleBinList'); if(!el) return;
  const items=Array.isArray(state.recycleBin)?state.recycleBin:[];
  if(!items.length){ el.innerHTML='<div class="card empty"><i class="ti ti-recycle"></i><p>Recycle bin is empty.</p></div>'; return; }
  el.innerHTML = items.map(item=>{
    const payload=item.payload||{};
    const pName=payload.patientName || payload.patient?.patientName || payload.installment?.patientName || '';
    const pId=payload.patientId || payload.patient?.patientId || '';
    const date=payload.date || payload.installment?.date || payload.payoutDate || '';
    const amount=payload.amount ?? payload.installment?.amount ?? '';
    const meta=[pName?`Name: ${escapeHtml(pName)}`:'', pId?`Patient ID: ${escapeHtml(pId)}`:'', date?`Date: ${fmtDate(date)}`:'', amount!==''?`Amount: ${money(amount)}`:''].filter(Boolean).join(' · ');
    return `<div class="entry recycle-entry"><div><div class="name"><span class="badge misc">${escapeHtml(item.kind||'deleted')}</span> ${escapeHtml(item.label||'Deleted item')}</div><div class="meta">Deleted: ${fmtDate(String(item.deletedAt||'').slice(0,10))}${meta?' · '+meta:''}</div></div><div class="small-actions recycle-actions"><button class="primary" onclick="restoreRecycleItem('${item.id}')"><i class="ti ti-arrow-back-up"></i> Restore</button><button class="danger-btn" onclick="deleteRecycleItemForever('${item.id}')"><i class="ti ti-trash"></i> Delete forever</button></div></div>`;
  }).join('');
}
function restoreRecycleItem(id){
  state.recycleBin = Array.isArray(state.recycleBin)?state.recycleBin:[];
  const item=state.recycleBin.find(x=>x.id===id); if(!item) return toast('Item not found in recycle bin');
  const p=clone(item.payload||{});
  if(item.kind==='counseling'){
    state.counseling=state.counseling||[]; if(!state.counseling.some(x=>x.id===p.id)) state.counseling.push(p);
  } else if(item.kind==='consultation'){
    state.consultations=state.consultations||[]; if(!state.consultations.some(x=>x.id===p.id)) state.consultations.push(p);
  } else if(item.kind==='misc'){
    state.miscellaneous=state.miscellaneous||[]; if(!state.miscellaneous.some(x=>x.id===p.id)) state.miscellaneous.push(p);
  } else if(item.kind==='rtmsInstallment'){
    const patient=state.rtmsPatients.find(x=>x.id===p.patientId || x.id===p.parentId || x.patientId===p.patientCode);
    if(!patient) return toast('Cannot restore: rTMS patient/course no longer exists');
    patient.installments=patient.installments||[];
    const inst=p.installment||p;
    if(!patient.installments.some(x=>x.id===inst.id || x.instId===inst.instId)) patient.installments.push(inst);
    if(typeof syncRtmsInstallmentToSessions==='function') syncRtmsInstallmentToSessions(patient, inst);
    if(typeof evaluateRtmsStatus==='function') evaluateRtmsStatus(patient, inst.date);
  } else if(item.kind==='rtmsPatient'){
    state.rtmsPatients=state.rtmsPatients||[]; if(!state.rtmsPatients.some(x=>x.id===p.id)) state.rtmsPatients.push(p);
    if(typeof syncAllRtmsInstallments==='function') syncAllRtmsInstallments({recheck:false});
  } else if(item.kind==='rtmsSettlement'){
    const patient=state.rtmsPatients.find(x=>x.id===p.patientId);
    if(!patient) return toast('Cannot restore settlement: rTMS patient/course no longer exists');
    patient.status=p.status||patient.status; patient.payoutDate=p.payoutDate||''; patient.closedDate=p.closedDate||''; if(p.closedPayout!=null) patient.closedPayout=p.closedPayout;
  } else if(item.kind==='fullBackup'){
    const keepBin = (state.recycleBin||[]).filter(x=>x.id!==id);
    state = clone(p);
    state.recycleBin = keepBin;
  } else { return toast('This deleted item type cannot be restored'); }
  state.recycleBin = (state.recycleBin||[]).filter(x=>x.id!==id);
  saveState(); renderAll(); toast('Restored from recycle bin');
}
async function deleteRecycleItemForever(id){
  const item=(state.recycleBin||[]).find(x=>x.id===id);
  const ok = await confirmAction({
    title:'<i class="ti ti-alert-triangle"></i> Delete forever?',
    message:'This will permanently remove this item from the recycle bin.',
    details:item ? (item.label || item.kind || 'Deleted item') : '',
    okText:'<i class="ti ti-trash"></i> Delete forever'
  });
  if(!ok) return;
  state.recycleBin=(state.recycleBin||[]).filter(x=>x.id!==id);
  saveState(); renderRecycleBin(); toast('Deleted forever');
}
async function emptyRecycleBin(){
  const count=(state.recycleBin||[]).length;
  if(!count) return toast('Recycle bin is already empty');
  const ok = await confirmAction({
    title:'<i class="ti ti-alert-triangle"></i> Empty recycle bin?',
    message:'This will permanently delete all items in the recycle bin.',
    details:`${count} item(s) will be removed permanently.`,
    okText:'<i class="ti ti-trash"></i> Empty bin'
  });
  if(!ok) return;
  state.recycleBin=[]; saveState(); renderRecycleBin(); toast('Recycle bin emptied');
}

let historyUndoTimer = null;
let historyUndoSnapshot = null;
function ensureUndoBar(){
  let bar=document.getElementById('undoBar');
  if(!bar){
    bar=document.createElement('div');
    bar.id='undoBar';
    bar.className='undo-bar';
    bar.innerHTML='<span id="undoText">Entry deleted</span><button id="undoBtn" type="button">Undo</button>';
    document.body.appendChild(bar);
    bar.querySelector('#undoBtn').addEventListener('click', undoHistoryDelete);
  }
  return bar;
}
function showUndoBar(message){
  const bar=ensureUndoBar();
  bar.querySelector('#undoText').textContent = message || 'Entry deleted';
  bar.classList.add('show');
  clearTimeout(historyUndoTimer);
  historyUndoTimer=setTimeout(()=>{ bar.classList.remove('show'); historyUndoSnapshot=null; },10000);
}
function undoHistoryDelete(){
  if(!historyUndoSnapshot) return;
  state = historyUndoSnapshot;
  historyUndoSnapshot = null;
  clearTimeout(historyUndoTimer);
  const bar=document.getElementById('undoBar'); if(bar) bar.classList.remove('show');
  saveState(); renderAll(); toast('Delete undone');
}
async function deleteHistoryEntry(kind,id,parentId){
  let label = 'this entry';
  if(kind==='counseling'){ const item=state.counseling.find(x=>x.id===id); if(item) label = `${item.patientName || participantPrimary(item.participants||[]).name || 'Counseling entry'} · ${fmtDate(item.date)}`; }
  else if(kind==='consultation'){ const item=state.consultations.find(x=>x.id===id); if(item) label = `${item.patientName || 'Consultation entry'} · ${fmtDate(item.date)}`; }
  else if(kind==='misc'){ const item=state.miscellaneous.find(x=>x.id===id); if(item) label = `${item.patientName || 'Miscellaneous entry'} · ${fmtDate(item.date)}`; }
  else if(kind==='rtms'){ const p=state.rtmsPatients.find(x=>x.id===parentId); const inst=p?.installments?.find(x=>x.id===id || x.instId===id); if(p && inst) label = `${p.patientName || 'rTMS patient'} · ${fmtDate(inst.date)} · ${money(inst.amount||0)}`; }
  else if(kind==='rtmsPayout'){ const p=state.rtmsPatients.find(x=>`payout_${x.id}`===id || x.id===parentId); if(p) label = `${p.patientName || 'rTMS patient'} · settlement/payout`; }
  const ok = await confirmAction({
    title:'<i class="ti ti-alert-triangle"></i> Delete entry?',
    message:'This entry will be moved to Recycle Bin. You can restore it later if needed.',
    details: label,
    okText:'<i class="ti ti-trash"></i> Delete entry'
  });
  if(!ok) return;
  historyUndoSnapshot = clone(state);
  let message='Entry deleted';
  if(kind==='counseling'){ const item=state.counseling.find(x=>x.id===id); if(item) recycleDeletedItem('counseling', null, item); state.counseling=state.counseling.filter(x=>x.id!==id); message='Counseling entry deleted'; }
  else if(kind==='consultation'){ const item=state.consultations.find(x=>x.id===id); if(item) recycleDeletedItem('consultation', null, item); state.consultations=state.consultations.filter(x=>x.id!==id); message='Consultation entry deleted'; }
  else if(kind==='misc'){ const item=state.miscellaneous.find(x=>x.id===id); if(item) recycleDeletedItem('misc', null, item); state.miscellaneous=state.miscellaneous.filter(x=>x.id!==id); message='Miscellaneous entry deleted'; }
  else if(kind==='rtms'){ const p=state.rtmsPatients.find(x=>x.id===parentId); if(p){ const inst=(p.installments||[]).find(x=>x.id===id || x.instId===id); if(inst){ recycleDeletedItem('rtmsInstallment', null, {patientId:p.id, patientCode:p.patientId, patientName:p.patientName, installment:inst}); removeRtmsSessionMirror(inst.instId || inst.id); } p.installments=(p.installments||[]).filter(x=>x.id!==id && x.instId!==id); evaluateRtmsStatus(p); message='rTMS payment/session entry deleted'; } }
  else if(kind==='rtmsPayout'){ const p=state.rtmsPatients.find(x=>`payout_${x.id}`===id || x.id===parentId); if(p){ recycleDeletedItem('rtmsSettlement', null, {patientId:p.id, patientCode:p.patientId, patientName:p.patientName, status:p.status, payoutDate:p.payoutDate, closedDate:p.closedDate, closedPayout:p.closedPayout}); p.status='active'; p.payoutDate=''; p.closedDate=''; syncAllRtmsInstallments({recheck:false}); message='rTMS full settlement reverted'; } }
  saveState(); renderAll(); showUndoBar(message);
}
