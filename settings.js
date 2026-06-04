
const THEME_PALETTES = {
  karla: {label:'KARLA Teal', kd:'#0d3b35', km:'#1a6b5a', kt:'#2a9d7f', kl:'#e8f5f1', bg:'#f0f7f5', line:'#cbe5df', accent:'#b9252a'},
  calm: {label:'Calm Blue', kd:'#123a5a', km:'#246b8f', kt:'#3aa7d8', kl:'#eaf6fb', bg:'#f3f8fb', line:'#c9e3ee', accent:'#f0a43a'},
  rose: {label:'Rose & Teal', kd:'#173f3a', km:'#1d7768', kt:'#d95c79', kl:'#fff0f4', bg:'#fff7f8', line:'#f0cfd8', accent:'#d93f4d'},
  plum: {label:'Premium Plum', kd:'#2b1b46', km:'#60408f', kt:'#8e63d2', kl:'#f3eefb', bg:'#f8f5fc', line:'#ddd0ef', accent:'#d08b2c'},
  mono: {label:'Clean Slate', kd:'#17212b', km:'#34495e', kt:'#5d8aa8', kl:'#eef3f6', bg:'#f6f8fa', line:'#d8e0e6', accent:'#c0392b'}
};
function applyTheme(){
  const key = (S.themePalette && THEME_PALETTES[S.themePalette]) ? S.themePalette : 'karla';
  const t = THEME_PALETTES[key];
  const r = document.documentElement;
  r.style.setProperty('--kd', t.kd); r.style.setProperty('--km', t.km); r.style.setProperty('--kt', t.kt); r.style.setProperty('--kl', t.kl);
  r.style.setProperty('--bg', t.bg); r.style.setProperty('--line', t.line); r.style.setProperty('--brand-accent', t.accent);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.kd);
}
function renderAppearance(){
  const sel=document.getElementById('themePalette'); const prev=document.getElementById('palettePreview');
  if(!sel || !prev) return;
  sel.value = (S.themePalette && THEME_PALETTES[S.themePalette]) ? S.themePalette : 'karla';
  const make = ([k,t]) => `<button type="button" class="palette-swatch ${sel.value===k?'active':''}" data-theme-choice="${k}" title="${t.label}"><span style="background:${t.kd}"></span><span style="background:${t.km}"></span><span style="background:${t.kt}"></span><small>${t.label}</small></button>`;
  prev.innerHTML = Object.entries(THEME_PALETTES).map(make).join('');
}
function saveAppearance(){
  const sel=document.getElementById('themePalette'); if(!sel) return;
  S.themePalette = sel.value; applyTheme(); saveState(); renderAppearance(); toast('Appearance saved');
}
function choosePalette(key){ if(!THEME_PALETTES[key]) return; const sel=document.getElementById('themePalette'); if(sel) sel.value=key; S.themePalette=key; applyTheme(); renderAppearance(); }

const TEMPLATE_LABELS = [
  ['appointment','Appointment Reminder'], ['rtms','rTMS Session Reminder'], ['payment','Payment Pending'], ['thanks','Thank You']
];
function renderMessageTemplates(){
  const el=document.getElementById('messageTemplatesEditor'); if(!el) return;
  S.messageTemplates = Object.assign({}, DEFAULT_STATE.settings.messageTemplates, S.messageTemplates || {});
  el.innerHTML = TEMPLATE_LABELS.map(([k,l])=>`<label>${l}<textarea data-template-key="${k}" rows="4">${escapeHtml(S.messageTemplates[k]||'')}</textarea></label>`).join('');
}
function saveMessageTemplates(){
  S.messageTemplates = S.messageTemplates || {};
  document.querySelectorAll('[data-template-key]').forEach(t=>S.messageTemplates[t.dataset.templateKey]=t.value.trim());
  saveState(); toast('Message templates saved');
}

const RATE_LABELS = [
  ['consultation_own','Consultation — Own Patient'],
  ['individual_own','Individual — Own Patient'],['individual_clinic','Individual — Clinic Patient'],
  ['couples_own','Couples — Own Patient'],['couples_clinic','Couples — Clinic Patient'],
  ['family_own','Family/Couples — Own Patient'],['family_clinic','Family/Couples — Clinic Patient'],
  ['misc_first_visit','Miscellaneous — 1st Visit'],['misc_online_session','Miscellaneous — Online Session'],['misc_intern_training','Miscellaneous — Intern Training'],['misc_other','Miscellaneous — Other'],
  ['rtms_own_defaultCourse','rTMS Own Patient — Default Course Fee'],['rtms_jubilee_defaultCourse','rTMS Clinic Jubilee Hills — Default Course Fee'],['rtms_kukatpally_defaultCourse','rTMS Clinic Kukatpally — Default Course Fee'],['rtms_jubilee_perSession','rTMS Clinic Jubilee Hills — Payout per Session'],['rtms_kukatpally_perSession','rTMS Clinic Kukatpally — Payout per Session']
];
const CUT_LABELS = [
  ['consultation_own','Consultation — Own Patient'],
  ['individual_own','Individual — Own Patient'],['individual_clinic','Individual — Clinic Patient'],
  ['couples_own','Couples — Own Patient'],['couples_clinic','Couples — Clinic Patient'],
  ['family_own','Family/Couples — Own Patient'],['family_clinic','Family/Couples — Clinic Patient'],
  ['misc_first_visit','Miscellaneous — 1st Visit'],['misc_online_session','Miscellaneous — Online Session'],['misc_intern_training','Miscellaneous — Intern Training'],['misc_other','Miscellaneous — Other']
];
function editorHtml(labels, kind){
  return labels.map(([k,l])=>`<div class="setting-row"><label>${l}</label><input data-${kind}="${k}" type="number" ${kind==='cut'?'min="0" max="100" step="0.01"':'min="0" step="1"'} value="${kind==='rate' ? (S.rates[k]||0) : (S.cuts[k]||0)}"></div>`).join('');
}
function renderSettings(){
  const rates=document.getElementById('ratesEditor'), cuts=document.getElementById('cutsEditor');
  const ratesModal=document.getElementById('ratesModalEditor'), cutsModal=document.getElementById('cutsModalEditor');
  const rateHtml = editorHtml(RATE_LABELS, 'rate') + `<div class="rule-box"><b>Fixed rTMS payout rules</b><br>Own Patient: 50% of total course fee.<br>Clinic Jubilee Hills: payout/session × sessions allotted.<br>Clinic Kukatpally: payout/session × sessions allotted.<br>All are paid only after total collection reaches the course fee.</div>`;
  const cutHtml = editorHtml(CUT_LABELS, 'cut') + `<div class="rule-box"><b>Note</b><br>rTMS cuts are rule-based, so rTMS cut percentages are not edited here.</div>`;
  if(rates) rates.innerHTML = rateHtml;
  if(cuts) cuts.innerHTML = cutHtml;
  if(ratesModal) ratesModal.innerHTML = rateHtml;
  if(cutsModal) cutsModal.innerHTML = cutHtml;
  renderMessageTemplates();
  renderAppearance();
  document.getElementById('newPin').value=''; document.getElementById('recoveryEmail').value=S.recoveryEmail||''; document.getElementById('autoLockMinutes').value=String(S.autoLockMinutes ?? 5);
}
function saveRates(){ document.querySelectorAll('[data-rate]').forEach(i=>S.rates[i.dataset.rate]=number(i.value)); syncRtmsRates(); saveState(); renderAll(); toast('Rates saved'); }
function saveCuts(){ document.querySelectorAll('[data-cut]').forEach(i=>S.cuts[i.dataset.cut]=number(i.value)); saveState(); renderAll(); toast('Cut percentages saved'); }
function effectivePin(){ return /^\d{4}$/.test(String(S.pin||'')) ? String(S.pin) : '0000'; }
function savePrivacy(){
  const pin=document.getElementById('newPin').value.trim();
  if(pin){ if(!/^\d{4}$/.test(pin)) return toast('PIN must be 4 digits'); S.pin=pin; }
  S.recoveryEmail=document.getElementById('recoveryEmail').value.trim().toLowerCase();
  S.autoLockMinutes=number(document.getElementById('autoLockMinutes').value);
  saveState(); setupLockTimer(); toast('Privacy settings saved');
}
function openRatesModal(){ renderSettings(); document.getElementById('ratesDialog').showModal(); }
function openCutsModal(){ renderSettings(); document.getElementById('cutsDialog').showModal(); }
function updatePinDots(){
  const len=(document.getElementById('pinInput')?.value||'').length;
  document.querySelectorAll('#pinDots span').forEach((d,i)=>d.classList.toggle('filled', i<len));
}
function clearRecoverBox(){
  const box=document.getElementById('recoverBox'); const hint=document.getElementById('recoverHint'); const email=document.getElementById('recoverEmailInput');
  box?.classList.add('hidden'); hint?.classList.add('hidden'); if(email) email.value='';
}
function showLock(){
  const screen=document.getElementById('lockScreen'); const input=document.getElementById('pinInput');
  screen.classList.remove('hidden'); input.value=''; updatePinDots(); clearRecoverBox(); setTimeout(()=>input.focus(),30);
}
function unlock(){
  const input=document.getElementById('pinInput'); const v=input.value;
  if(v === effectivePin()){
    document.getElementById('lockScreen').classList.add('hidden'); input.value=''; updatePinDots(); setupLockTimer();
  } else { input.value=''; updatePinDots(); toast('Wrong PIN'); }
}
function addPinDigit(d){
  const input=document.getElementById('pinInput');
  if(input.value.length>=4) return;
  input.value += String(d); updatePinDots();
  if(input.value.length===4) setTimeout(unlock,120);
}
function backPinDigit(){ const input=document.getElementById('pinInput'); input.value=input.value.slice(0,-1); updatePinDots(); }
function clearPinInput(){ const input=document.getElementById('pinInput'); input.value=''; updatePinDots(); }
let lockTimer=null;
function setupLockTimer(){ clearTimeout(lockTimer); const mins=number(S.autoLockMinutes); if(!mins) return; lockTimer=setTimeout(showLock, mins*60*1000); }
function bumpLockTimer(){ if(document.getElementById('lockScreen')?.classList.contains('hidden')) setupLockTimer(); }
function recoverHint(){
  const box=document.getElementById('recoverBox'); const hint=document.getElementById('recoverHint');
  box.classList.toggle('hidden'); hint.classList.add('hidden');
  if(!box.classList.contains('hidden')) document.getElementById('recoverEmailInput').focus();
}
function revealPinFromEmail(){
  const saved=(S.recoveryEmail||'').trim().toLowerCase();
  const entered=(document.getElementById('recoverEmailInput').value||'').trim().toLowerCase();
  const hint=document.getElementById('recoverHint');
  if(!saved){ hint.textContent='No backup email is saved. Default PIN is 0000 unless changed.'; hint.classList.remove('hidden'); return; }
  if(entered && entered===saved){ hint.innerHTML=`PIN: <b>${escapeHtml(effectivePin())}</b>`; hint.classList.remove('hidden'); }
  else { hint.textContent='Backup email does not match.'; hint.classList.remove('hidden'); }
}
