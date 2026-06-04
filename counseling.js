function counselingDefaultRate(subtype){ return number(S.rates[subtype]); }
function counselingCutForSubtype(subtype){ return number(S.cuts[subtype]); }
function billingValue(input){ return input && input.value !== '' ? number(input.value) : null; }
function writeBilling(input, value, decimals){
  if(!input) return;
  if(value === null || value === undefined || !Number.isFinite(number(value))){ input.value=''; return; }
  const n = number(value);
  input.value = decimals ? String(Math.round(n * 100) / 100) : formatIndianNumberString(Math.round(n));
}
function runBillingCalculator(form, editedName){
  if(!form) return;
  const amountInput=form.elements.amount, cutInput=form.elements.cutPercent, payoutInput=form.elements.payout;
  if(!amountInput || !cutInput || !payoutInput) return;
  const billed=billingValue(amountInput), cut=billingValue(cutInput), payout=billingValue(payoutInput);
  if(editedName === 'amount'){
    if(amountInput.value === '') return;
    if(cut !== null) writeBilling(payoutInput, billed * cut / 100, false);
    else if(payout !== null && billed > 0) writeBilling(cutInput, payout / billed * 100, true);
  } else if(editedName === 'cutPercent'){
    if(cutInput.value === '') return;
    if(billed !== null) writeBilling(payoutInput, billed * cut / 100, false);
    else if(payout !== null && cut > 0) writeBilling(amountInput, payout / (cut/100), false);
  } else if(editedName === 'payout'){
    if(payoutInput.value === '') return;
    if(billed !== null && billed > 0) writeBilling(cutInput, payout / billed * 100, true);
    else if(cut !== null && cut > 0) writeBilling(amountInput, payout / (cut/100), false);
  }
}
function attachBillingCalculator(form, previewFn){
  if(!form || form.dataset.billingWired === '1') return;
  ['amount','cutPercent','payout'].forEach(name=>{
    const input=form.elements[name];
    if(input) input.addEventListener('input', ()=>{ runBillingCalculator(form, name); if(previewFn) previewFn(); });
  });
  form.dataset.billingWired='1';
}
function applyBillingDefaults(form, defaultBilled, defaultCut, force=false){
  if(!form) return;
  if(form.elements.amount && (force || form.elements.amount.value === '') && number(defaultBilled)>0) form.elements.amount.value = formatIndianNumberString(defaultBilled);
  if(form.elements.cutPercent && (force || form.elements.cutPercent.value === '') && number(defaultCut)>0) form.elements.cutPercent.value = defaultCut;
  runBillingCalculator(form, 'cutPercent');
  if(typeof setupCommaNumberInputs==='function') setupCommaNumberInputs(form);
}
function billingPreviewText(form, prefix){
  const billed=number(form.elements.amount?.value), cut=number(form.elements.cutPercent?.value), payout=number(form.elements.payout?.value);
  return `${prefix} · Billed ${money(billed)} · Cut ${cut ? pct(cut) : '—'} · My payout ${money(payout)}`;
}
function updateCounselParticipants(){
  const f=document.getElementById('counselingForm'); if(!f) return;
  const {sessionType}=parseSubtype(f.elements.subtype.value);
  const wrap=document.getElementById('counselParticipants');
  const addBtn=document.getElementById('addCounselParticipant');
  const existing=[...wrap.querySelectorAll('.participant-row')].map(row=>({
    id:row.querySelector('[data-pid]')?.value||'', name:row.querySelector('[data-pname]')?.value||'', phone:row.querySelector('[data-phone]')?.value||'', email:row.querySelector('[data-email]')?.value||'', age:row.querySelector('[data-age]')?.value||'', genderAtBirth:row.querySelector('[data-gender]')?.value||''
  }));
  let minRows = sessionType === 'individual' ? 1 : 2;
  let rows = existing.length ? existing : [];
  while(rows.length < minRows) rows.push({id:'', name:'', phone:'', email:'', age:'', genderAtBirth:''});
  if(sessionType === 'individual') rows = rows.slice(0,1);
  addBtn.style.display = sessionType === 'family' ? '' : 'none';
  wrap.innerHTML = rows.map((p,idx)=>participantRowHtml(idx,p, sessionType==='family' && idx>=2)).join('');
  wireParticipantPhoneAutofill(wrap);
}
function participantRowHtml(idx,p, removable){
  return `<div class="participant-row">
    <div class="participant-title">${idx===0?'Primary':`Participant ${idx+1}`}</div>
    <input data-pid placeholder="ID" value="${escapeAttr(p.id||'')}">
    <input data-pname placeholder="Name" value="${escapeAttr(p.name||'')}">
    <input data-phone placeholder="Phone" value="${escapeAttr(p.phone||'')}">
    <input data-email type="email" placeholder="Email (optional)" value="${escapeAttr(p.email||'')}">
    <input data-age type="number" min="0" max="120" step="1" placeholder="Age" value="${escapeAttr(p.age||'')}">
    <select data-gender>
      <option value="" ${!p.genderAtBirth?'selected':''}>Gender at birth</option>
      ${['Female','Male','Intersex','Other/Unknown'].map(g=>`<option value="${g}" ${String(p.genderAtBirth||'')===g?'selected':''}>${g}</option>`).join('')}
    </select>
    ${removable?'<button type="button" class="danger small" onclick="this.closest(\'.participant-row\').remove(); updateCounselPreview();">Remove</button>':'<span></span>'}
  </div>`;
}
function getCounselParticipants(){
  return [...document.querySelectorAll('#counselParticipants .participant-row')].map(r=>({
    id:r.querySelector('[data-pid]').value.trim(), name:r.querySelector('[data-pname]').value.trim(), phone:r.querySelector('[data-phone]').value.trim(), email:r.querySelector('[data-email]')?.value.trim() || '', age:r.querySelector('[data-age]')?.value.trim() || '', genderAtBirth:r.querySelector('[data-gender]')?.value || ''
  })).filter(p=>p.id || p.name || p.phone || p.email || p.age || p.genderAtBirth);
}
function updateCounselPreview(){
  const f=document.getElementById('counselingForm'); if(!f) return;
  const out=document.getElementById('counselPreview');
  if(f.elements.amount.value!=='' || f.elements.cutPercent.value!=='' || f.elements.payout.value!==''){
    out.textContent = billingPreviewText(f, `${sessionLabel(parseSubtype(f.elements.subtype.value).sessionType)} · ${sourceLabel(parseSubtype(f.elements.subtype.value).source)}`);
    out.classList.add('show');
  } else out.classList.remove('show');
}
function fillCounselDefaultRate(force=false){
  const f=document.getElementById('counselingForm'); if(!f) return;
  const subtype=f.elements.subtype.value;
  applyBillingDefaults(f, counselingDefaultRate(subtype), counselingCutForSubtype(subtype), force);
  updateCounselParticipants(); updateCounselPreview();
}
function addCounselParticipant(){
  const wrap=document.getElementById('counselParticipants');
  const idx=wrap.querySelectorAll('.participant-row').length;
  wrap.insertAdjacentHTML('beforeend', participantRowHtml(idx,{id:'',name:'',phone:'',email:'',age:'',genderAtBirth:''}, true));
  wireParticipantPhoneAutofill(wrap);
}
function saveCounseling(e){
  e.preventDefault(); const f=e.currentTarget;
  runBillingCalculator(f, 'cutPercent');
  const subtype=f.elements.subtype.value; const {sessionType,source}=parseSubtype(subtype);
  const participants=getCounselParticipants();
  if(!participants.length || !participants[0].name) return toast('Enter at least the primary participant name');
  if(f.elements.amount.value==='' || f.elements.cutPercent.value==='' || f.elements.payout.value==='') return toast('Enter any two billing fields so the third can be calculated');
  const primary=participantPrimary(participants); const amount=number(f.elements.amount.value); const cutPercent=number(f.elements.cutPercent.value); const payout=number(f.elements.payout.value);
  participants.forEach(p=>rememberPhone(p.id, p.name, p.phone, {email:p.email, age:p.age, genderAtBirth:p.genderAtBirth}));
  const item={id:uid('counsel'), date:f.elements.date.value, referralSource:f.elements.referralSource?.value||'', referralOther:f.elements.referralOther?.value.trim()||'', subtype, sessionType, source, patientId:primary.id, patientName:primary.name, phone:primary.phone, email:primary.email||'', participants, amount, cutPercent, payout, notes:f.elements.notes.value.trim(), edited:false};
  state.counseling.push(item); saveState(); f.reset(); f.elements.date.value=todayISO(); setupReferralFields(f); updateCounselParticipants(); fillCounselDefaultRate(); renderAll(); toast('Counseling session saved');
}
function updateConsultPreview(){
  const f=document.getElementById('consultationForm'); if(!f) return;
  const out=document.getElementById('consultPreview');
  if(f.elements.amount.value!=='' || f.elements.cutPercent.value!=='' || f.elements.payout.value!==''){ out.textContent=billingPreviewText(f, 'Consultation · Own Patient only'); out.classList.add('show'); }
  else out.classList.remove('show');
}
function fillConsultDefault(force=false){
  const f=document.getElementById('consultationForm'); if(!f) return;
  applyBillingDefaults(f, S.rates.consultation_own, S.cuts.consultation_own, force);
  updateConsultPreview();
}
function saveConsultation(e){
  e.preventDefault(); const f=e.currentTarget; runBillingCalculator(f, 'cutPercent');
  if(f.elements.amount.value==='' || f.elements.cutPercent.value==='' || f.elements.payout.value==='') return toast('Enter any two billing fields so the third can be calculated');
  const amount=number(f.elements.amount.value), cutPercent=number(f.elements.cutPercent.value), payout=number(f.elements.payout.value);
  rememberPhone(f.elements.patientId.value, f.elements.patientName.value, f.elements.phone.value, {email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||''});
  state.consultations.push({id:uid('consult'), date:f.elements.date.value, referralSource:f.elements.referralSource?.value||'', referralOther:f.elements.referralOther?.value.trim()||'', patientId:f.elements.patientId.value.trim(), patientName:f.elements.patientName.value.trim(), phone:f.elements.phone.value.trim(), email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||'', source:'own', sessionType:'consultation', amount, cutPercent, payout, notes:f.elements.notes.value.trim(), edited:false});
  saveState(); f.reset(); f.elements.date.value=todayISO(); setupReferralFields(f); fillConsultDefault(); renderAll(); toast('Consultation saved');
}
function toggleMiscOther(){
  const f=document.getElementById('miscForm'); if(!f) return;
  document.getElementById('miscOtherWrap').classList.toggle('hidden', f.elements.category.value !== 'other');
}
function updateMiscPreview(){
  const f=document.getElementById('miscForm'); if(!f) return;
  const out=document.getElementById('miscPreview');
  if(f.elements.amount.value!=='' || f.elements.cutPercent.value!=='' || f.elements.payout.value!==''){ out.textContent=billingPreviewText(f, miscLabel(f.elements.category.value, f.elements.otherText.value)); out.classList.add('show'); }
  else out.classList.remove('show');
}
function fillMiscDefault(force=false){
  const f=document.getElementById('miscForm'); if(!f) return;
  const key=`misc_${f.elements.category.value}`;
  applyBillingDefaults(f, S.rates[key], S.cuts[key], force);
  toggleMiscOther(); updateMiscPreview();
}
function saveMisc(e){
  e.preventDefault(); const f=e.currentTarget; const category=f.elements.category.value; runBillingCalculator(f, 'cutPercent');
  if(category==='other' && !f.elements.otherText.value.trim()) return toast('Please specify the Other category');
  if(f.elements.amount.value==='' || f.elements.cutPercent.value==='' || f.elements.payout.value==='') return toast('Enter any two billing fields so the third can be calculated');
  const miscName=f.elements.patientName.value.trim() || miscLabel(category, f.elements.otherText.value.trim());
  rememberPhone(f.elements.patientId.value, miscName, f.elements.phone.value, {email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||''});
  state.miscellaneous.push({id:uid('misc'), date:f.elements.date.value, referralSource:f.elements.referralSource?.value||'', referralOther:f.elements.referralOther?.value.trim()||'', category, otherText:f.elements.otherText.value.trim(), patientId:f.elements.patientId.value.trim(), patientName:miscName, phone:f.elements.phone.value.trim(), email:f.elements.email?.value.trim()||'', age:f.elements.age?.value.trim()||'', genderAtBirth:f.elements.genderAtBirth?.value||'', source:'own', sessionType:'misc', amount:number(f.elements.amount.value), cutPercent:number(f.elements.cutPercent.value), payout:number(f.elements.payout.value), notes:f.elements.notes.value.trim(), edited:false});
  saveState(); f.reset(); f.elements.date.value=todayISO(); setupReferralFields(f); toggleMiscOther(); fillMiscDefault(); renderAll(); toast('Miscellaneous entry saved');
}
function escapeAttr(v){ return String(v??'').replace(/[&<>\"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;','"':'&quot;'}[c])); }
