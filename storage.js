const STORAGE_KEY = 'karla_billing_v2_state';
function makeLocalId(prefix='id'){ return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`; }
const DEFAULT_STATE = {
  version: 'v2.9.14-wide-layout',
  settings: {
    rates: {
      individual_own: 1500, individual_clinic: 1000,
      couples_own: 2500, couples_clinic: 1800,
      family_own: 2500, family_clinic: 1800,
      consultation_own: 1500,
      misc_first_visit: 0, misc_online_session: 0, misc_intern_training: 0, misc_other: 0,
      rtms_own_defaultCourse: 21000,
      rtms_jubilee_defaultCourse: 21000,
      rtms_kukatpally_defaultCourse: 15000,
      rtms_jubilee_perSession: 750,
      rtms_kukatpally_perSession: 500
    },
    cuts: {
      individual_own: 70, individual_clinic: 40,
      couples_own: 70, couples_clinic: 40,
      family_own: 70, family_clinic: 40,
      consultation_own: 100,
      misc_first_visit: 100, misc_online_session: 100, misc_intern_training: 100, misc_other: 100
    },
    monthlyTarget: 0,
    pin: '0000',
    recoveryEmail: '',
    autoLockMinutes: 5,
    themePalette: 'karla',
    messageTemplates: {
      appointment: 'This is a gentle reminder about your appointment at KARLA Mind & Neuromodulation. Please let us know if you need to reschedule.',
      rtms: 'This is a reminder for your upcoming rTMS session at KARLA Mind & Neuromodulation. Please arrive on time for the session.',
      payment: 'This is a gentle reminder that your payment is pending at KARLA Mind & Neuromodulation. Kindly complete it at your convenience.',
      thanks: 'Thank you for visiting KARLA Mind & Neuromodulation.'
    },
    cloudSync: {
      url: '',
      key: '',
      autoSync: true,
      clientId: '',
      deviceName: '',
      lastSyncAt: '',
      lastLoadAt: '',
      status: 'Not connected'
    },
    _phones: {}
  },
  _phones: {},
  counseling: [],
  consultations: [],
  miscellaneous: [],
  rtmsPatients: [],
  sessions: [],
  recycleBin: [],
  audit: []
};
let state = loadState();
Object.defineProperty(window, 'S', { get(){ state._phones = state._phones || state.settings._phones || {}; state.settings._phones = state._phones; state.sessions = state.sessions || []; state.settings.sessions = state.sessions; return state.settings; } });
function clone(obj){ return JSON.parse(JSON.stringify(obj)); }
function loadState(){
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return clone(DEFAULT_STATE);
    const loaded = migrateState(JSON.parse(raw));
    return mergeDefaults(clone(DEFAULT_STATE), loaded);
  } catch(err){ console.error(err); return clone(DEFAULT_STATE); }
}
function migrateState(s){
  s = s || {};
  s._phones = s._phones || s.settings?._phones || {};
  s.settings = s.settings || {};
  s.settings.rates = s.settings.rates || {};
  // rTMS defaults to a 6-session billing block, but individual patients may be allotted up to 12 sessions.
  // Upgrade only old default values so saved custom values are not overwritten.
  if(s.settings.rates.rtms_own_defaultCourse == null || Number(s.settings.rates.rtms_own_defaultCourse) === 42000) s.settings.rates.rtms_own_defaultCourse = 21000;
  if(s.settings.rates.rtms_jubilee_defaultCourse == null || Number(s.settings.rates.rtms_jubilee_defaultCourse) === 42000) s.settings.rates.rtms_jubilee_defaultCourse = 21000;
  if(s.settings.rates.rtms_kukatpally_defaultCourse == null || Number(s.settings.rates.rtms_kukatpally_defaultCourse) === 30000) s.settings.rates.rtms_kukatpally_defaultCourse = 15000;
  s.settings._phones = s._phones;
  s.settings.messageTemplates = Object.assign({}, DEFAULT_STATE.settings.messageTemplates, s.settings.messageTemplates || {});
  s.settings.cloudSync = Object.assign({}, DEFAULT_STATE.settings.cloudSync, s.settings.cloudSync || {});
  if(!s.settings.cloudSync.clientId) s.settings.cloudSync.clientId = makeLocalId('device');
  buildPhonebookFromState(s);
  s.consultations = s.consultations || [];
  s.miscellaneous = s.miscellaneous || [];
  s.sessions = s.sessions || [];
  s.recycleBin = Array.isArray(s.recycleBin) ? s.recycleBin : [];
  if(s.settings) s.settings.sessions = s.sessions;
  if(Array.isArray(s.counseling)){
    s.counseling.forEach(e=>{
      if(!e.subtype && e.sessionType && e.source) e.subtype = `${e.sessionType}_${e.source}`;
      if(e.sessionType === 'family' && !e.format) e.format = 'family';
      if(!e.participants) e.participants = [{id:e.patientId||'', name:e.patientName||'', phone:e.phone||'', email:e.email||'', age:e.age||'', genderAtBirth:e.genderAtBirth||''}];
      (e.participants||[]).forEach(pt=>{ if(pt.gender && !pt.genderAtBirth) pt.genderAtBirth = pt.gender; });
      if(e.cutPercent == null){ const cut = s.settings?.cuts?.[e.subtype]; e.cutPercent = cut != null ? Number(cut) : (e.amount ? Number(e.payout||0)/Number(e.amount)*100 : 0); }
    });
  }
  (s.consultations||[]).forEach(e=>{ if(e.cutPercent == null) e.cutPercent = e.amount ? Number(e.payout||0)/Number(e.amount)*100 : Number(s.settings?.cuts?.consultation_own||100); });
  (s.miscellaneous||[]).forEach(e=>{ if(e.cutPercent == null) e.cutPercent = e.amount ? Number(e.payout||0)/Number(e.amount)*100 : Number(s.settings?.cuts?.[`misc_${e.category}`]||100); });
  if(Array.isArray(s.rtmsPatients)){
    s.rtmsPatients.forEach(p=>{
      if(p.source === 'clinic') p.source = 'clinic_jubilee';
      p.plannedSessions = Math.min(12, Math.max(1, Number(p.plannedSessions || 6)));
      if((p.source === 'own' || p.source === 'clinic_jubilee') && Number(p.courseFee) === 42000) p.courseFee = 21000;
      if(p.source === 'clinic_kukatpally' && Number(p.courseFee) === 30000) p.courseFee = 15000;
      p.rootPatientKey = p.rootPatientKey || p.patientId;
      p.courseNo = Number(p.courseNo || 1);
      p.migrations = p.migrations || [];
      if(!p.totalPayout) p.totalPayout = 0;
      p.installments = p.installments || [];
      p.installments.forEach(i=>{ if(!i.id) i.id = uid('inst'); if(!i.instId) i.instId = i.id; if(!i.sessionNumbers && i.sessions) i.sessionNumbers = []; if(!i.sourceAtTime) i.sourceAtTime = p.source; });
    });
  }
  return s;
}

function buildPhonebookFromState(s){
  const upsert = (id, name, phone, extra={}) => {
    id = String(id||'').trim(); name = String(name||'').trim(); phone = String(phone||'').trim();
    if(!id) return;
    s._phones[id] = s._phones[id] || {};
    if(name) s._phones[id].name = name;
    if(phone) s._phones[id].phone = phone;
    ['email','age','genderAtBirth'].forEach(k=>{ if(extra && extra[k]) s._phones[id][k]=String(extra[k]); });
  };
  (s.counseling||[]).forEach(e=>{
    (e.participants||[]).forEach(pt=>upsert(pt.id, pt.name, pt.phone, {email:pt.email, age:pt.age, genderAtBirth:pt.genderAtBirth}));
    upsert(e.patientId, e.patientName, e.phone, {email:e.email, age:e.age, genderAtBirth:e.genderAtBirth});
  });
  (s.consultations||[]).forEach(e=>upsert(e.patientId, e.patientName, e.phone, {email:e.email, age:e.age, genderAtBirth:e.genderAtBirth}));
  (s.miscellaneous||[]).forEach(e=>upsert(e.patientId, e.patientName, e.phone, {email:e.email, age:e.age, genderAtBirth:e.genderAtBirth}));
  (s.rtmsPatients||[]).forEach(p=>upsert(p.patientId, p.patientName, p.phone, {email:p.email, age:p.age, genderAtBirth:p.genderAtBirth}));
}
function mergeDefaults(base, incoming){
  Object.keys(incoming || {}).forEach(k => {
    if(incoming[k] && typeof incoming[k] === 'object' && !Array.isArray(incoming[k])) base[k] = mergeDefaults(base[k] || {}, incoming[k]);
    else base[k] = incoming[k];
  });
  return base;
}
function saveState(opts = {}){
  if(typeof syncAllRtmsInstallments === 'function') syncAllRtmsInstallments({recheck:true});
  state.version = 'v2.9.14-wide-layout';
  state.sessions = state.sessions || [];
  state.settings.cloudSync = Object.assign({}, DEFAULT_STATE.settings.cloudSync, state.settings.cloudSync || {});
  if(!state.settings.cloudSync.clientId) state.settings.cloudSync.clientId = makeLocalId('device');
  state.settings._phones = state._phones = state._phones || state.settings._phones || {};
  state.settings.sessions = state.sessions;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if(!opts.skipCloud && typeof scheduleCloudSync === 'function') scheduleCloudSync('auto-save');
}
function replaceState(newState, opts = {}){
  state = mergeDefaults(clone(DEFAULT_STATE), migrateState(newState || {}));
  saveState(opts);
  return state;
}
function getFullState(){ return state; }
function resetState(){ state = clone(DEFAULT_STATE); saveState(); }
function exportJson(){
  const blob = new Blob([JSON.stringify(state, null, 2)], {type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `karla-billing-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(a.href);
}
function importJsonFile(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = () => {
      try { state = mergeDefaults(clone(DEFAULT_STATE), migrateState(JSON.parse(reader.result))); saveState(); resolve(); }
      catch(e){ reject(e); }
    };
    reader.onerror = reject;
    reader.readAsText(file);
  });
}
