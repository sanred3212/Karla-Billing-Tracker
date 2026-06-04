/* KARLA Billing Tracker — Google Sheet cloud sync
   Saves the full app state as JSON to a Google Apps Script web app.
   Save uses no-cors POST for reliability from static hosts; load uses JSONP. */
const KARLA_CLOUD_URL = 'https://script.google.com/macros/s/AKfycbzrl1IZ_F19K5DYCIWcGovtRCsPTJLCYEYdu-QrQCGbm-ZVITbCGR8h8beKIUfkRjlJxw/exec';
const KARLA_AUTH_KEY = 'karla_billing_v2_login_auth';
function readKarlaAuth(){ try{ return JSON.parse(localStorage.getItem(KARLA_AUTH_KEY)||'{}')||{}; }catch(_){ return {}; } }
function writeKarlaAuth(a){ try{ localStorage.setItem(KARLA_AUTH_KEY, JSON.stringify(a||{})); }catch(_){} }
function clearKarlaAuth(){ try{ localStorage.removeItem(KARLA_AUTH_KEY); }catch(_){} }
function karlaIsLoggedIn(){ const a=readKarlaAuth(); if(!(a && a.token)) return false; if(a.expiresAt && new Date(a.expiresAt).getTime() < Date.now()){ clearKarlaAuth(); return false; } return true; }
function setLoginVisible(show){ const el=document.getElementById('loginScreen'); if(el) el.classList.toggle('hidden', !show); const lo=document.getElementById('logoutBtn'); if(lo) lo.classList.toggle('hidden', show); }
function cloudPublicJsonp(payload){
  return new Promise((resolve,reject)=>{
    const cb='karlaLoginCb_'+Date.now()+'_'+Math.random().toString(36).slice(2);
    const sep=KARLA_CLOUD_URL.includes('?')?'&':'?';
    const script=document.createElement('script');
    const timer=setTimeout(()=>{ cleanup(); reject(new Error('Login request timed out')); }, 20000);
    function cleanup(){ clearTimeout(timer); delete window[cb]; script.remove(); }
    window[cb]=(data)=>{ cleanup(); resolve(data); };
    script.onerror=()=>{ cleanup(); reject(new Error('Could not contact cloud backend')); };
    script.src=`${KARLA_CLOUD_URL}${sep}payload=${encodeURIComponent(JSON.stringify(payload))}&callback=${encodeURIComponent(cb)}`;
    document.body.appendChild(script);
  });
}
async function sha256Hex(input){
  const data = new TextEncoder().encode(String(input || ''));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function karlaLogin(user, pass){
  const status=document.getElementById('loginStatus');
  if(status){ status.className='login-status muted'; status.textContent='Checking login...'; }
  try{
    const passwordHash = await sha256Hex(pass || '');
    const res=await cloudPublicJsonp({action:'login', user:String(user||'').trim(), passwordHash});
    if(!res || !res.ok || !res.token) throw new Error((res && res.error) || 'Login failed');
    writeKarlaAuth({user:String(user||'').trim(), token:res.token, loginAt:new Date().toISOString(), expiresAt:res.expiresAt || ''});
    const c=cloudCfg();
    c.url=KARLA_CLOUD_URL; c.key=res.token; c.autoSync=true; c.status='Logged in · cloud ready';
    writeCloudMeta(c);
    saveState({skipCloud:true});
    setLoginVisible(false);
    renderCloudSyncSettings();
    cloudStatusText('Logged in · cloud ready','ok');
    if(status){ status.className='login-status ok'; status.textContent='Login successful'; }
    if(!appHasMeaningfulData()){
      setTimeout(()=>cloudLoadLatest(), 250);
    } else {
      scheduleCloudSync('login');
    }
  }catch(e){
    if(status){ status.className='login-status error'; status.textContent=e.message || 'Login failed'; }
    toast(e.message || 'Login failed');
  }
}
function karlaLogout(){ clearKarlaAuth(); const c=cloudCfg(); c.key=''; c.status='Logged out'; writeCloudMeta(c); saveState({skipCloud:true}); setLoginVisible(true); renderCloudSyncSettings(); toast('Logged out'); }
function bindKarlaLogin(){
  const form=document.getElementById('loginForm');
  form?.addEventListener('submit', e=>{ e.preventDefault(); karlaLogin(document.getElementById('loginUser')?.value, document.getElementById('loginPass')?.value); });
  document.getElementById('logoutBtn')?.addEventListener('click', karlaLogout);
  const auth=readKarlaAuth();
  if(karlaIsLoggedIn()){ const c=cloudCfg(); c.url=KARLA_CLOUD_URL; c.key=auth.token; c.autoSync=true; c.status=c.status || 'Logged in'; writeCloudMeta(c); setLoginVisible(false); } else { setLoginVisible(true); }
}

let cloudSyncTimer = null;
let cloudSyncBusy = false;
const CLOUD_META_KEY = 'karla_billing_v2_cloud_meta';

function readCloudMeta(){
  try { return JSON.parse(localStorage.getItem(CLOUD_META_KEY) || '{}') || {}; } catch(_) { return {}; }
}
function writeCloudMeta(c){
  try {
    localStorage.setItem(CLOUD_META_KEY, JSON.stringify({
      lastSyncAt: c.lastSyncAt || '',
      lastLoadAt: c.lastLoadAt || '',
      lastAttemptAt: c.lastAttemptAt || '',
      lastConfirmedAt: c.lastConfirmedAt || '',
      lastBackupId: c.lastBackupId || '',
      status: c.status || ''
    }));
  } catch(_) {}
}

function cloudCfg(){
  const meta = readCloudMeta();
  // Important: localStorage cloud metadata is the freshest source for sync timestamps.
  // Older app state can contain a stale lastSyncAt, so meta must override it.
  const auth = readKarlaAuth();
  S.cloudSync = Object.assign({url:KARLA_CLOUD_URL, key:(auth && auth.token) || '', autoSync:true, clientId:'', deviceName:'', lastSyncAt:'', lastLoadAt:'', lastAttemptAt:'', lastConfirmedAt:'', lastBackupId:'', status:'Not connected'}, S.cloudSync || {}, meta);
  S.cloudSync.url = KARLA_CLOUD_URL;
  if(auth && auth.token) S.cloudSync.key = auth.token;
  if(!S.cloudSync.clientId) S.cloudSync.clientId = (typeof makeLocalId === 'function' ? makeLocalId('device') : `device_${Date.now()}`);
  return S.cloudSync;
}
function cloudConnected(){ const c=cloudCfg(); return !!(c.url && c.key); }
function cloudStatusText(text, tone='muted'){
  const c = S.cloudSync || {};
  const effective = c.lastSyncAt || c.lastAttemptAt || '';
  const el=document.getElementById('cloudSyncStatus');
  if(el){
    el.className=`cloud-status ${tone}`;
    el.innerHTML = `${escapeHtml(text)}${effective ? `<div class="cloud-status-sub">Last cloud save/attempt: ${escapeHtml(fmtDateTime(effective))}</div>` : ''}`;
  }
  const chip=document.getElementById('cloudSyncChip');
  if(chip){
    const display = tone === 'ok' && effective ? `☁ Synced ${fmtShortTime(effective)}` : (tone === 'warn' ? `☁ ${text}` : (cloudConnected() ? `☁ ${text}` : '☁ Cloud off'));
    chip.textContent=display;
    chip.dataset.tone=tone;
    chip.title = `${text}${effective ? ' · Last cloud save/attempt: '+fmtDateTime(effective) : ''}`;
  }
}
function renderCloudSyncSettings(){
  const c=cloudCfg();
  const url=document.getElementById('cloudScriptUrl');
  const key=document.getElementById('cloudSyncKey');
  const auto=document.getElementById('cloudAutoSync');
  const dev=document.getElementById('cloudDeviceName');
  const last=document.getElementById('cloudLastSync');
  if(url){ url.value=KARLA_CLOUD_URL; url.readOnly=true; url.closest('label')?.classList.add('hidden'); }
  if(key){ key.value=c.key ? 'Managed after login' : ''; key.readOnly=true; key.closest('label')?.classList.add('hidden'); }
  if(auto) auto.checked=c.autoSync !== false;
  if(dev) dev.value=c.deviceName || navigator.userAgent.split(')')[0].slice(0,60);
  if(last) last.innerHTML = `Last cloud save/attempt: <b>${(c.lastSyncAt || c.lastAttemptAt) ? fmtDateTime(c.lastSyncAt || c.lastAttemptAt) : 'Never'}</b><br>Last confirmed backup: <b>${c.lastConfirmedAt ? fmtDateTime(c.lastConfirmedAt) : (c.lastBackupId ? escapeHtml(c.lastBackupId).slice(0,8)+'…' : 'Not confirmed yet')}</b><br>Last cloud load: <b>${c.lastLoadAt ? fmtDateTime(c.lastLoadAt) : 'Never'}</b>`;
  cloudStatusText(c.status || (cloudConnected() ? (c.lastSyncAt ? 'Synced' : 'Ready to sync') : 'Not connected'), cloudConnected() ? (c.lastSyncAt ? 'ok' : 'warn') : 'muted');
}
function saveCloudSyncSettings(){
  const c=cloudCfg();
  const auth = readKarlaAuth();
  c.url=KARLA_CLOUD_URL;
  c.key=(auth && auth.token) || c.key || '';
  c.autoSync=!!document.getElementById('cloudAutoSync')?.checked;
  c.deviceName=(document.getElementById('cloudDeviceName')?.value || '').trim();
  c.status=cloudConnected()?'Ready':'Not connected';
  saveState({skipCloud:true});
  writeCloudMeta(c);
  renderCloudSyncSettings();
  toast('Cloud sync settings saved');
}
function scheduleCloudSync(reason='auto-save'){
  const c=cloudCfg();
  if(c.autoSync === false || !cloudConnected()) return;
  // Safety: do not let a blank new device overwrite an existing cloud backup automatically.
  // Manual "Backup to Cloud Now" is still allowed when the user intentionally clicks it.
  if(!appHasMeaningfulData() && !c.lastLoadAt && !c.lastSyncAt){
    c.status='Restore from cloud first';
    cloudStatusText('Restore from cloud first','warn');
    writeCloudMeta(c);
    renderCloudSyncSettings();
    return;
  }
  clearTimeout(cloudSyncTimer);
  c.status='Auto-sync pending...';
  c.lastAttemptAt = new Date().toISOString();
  cloudStatusText('Auto-sync pending...','warn');
  saveState({skipCloud:true});
  writeCloudMeta(c);
  cloudSyncTimer=setTimeout(()=>syncSaveToCloud(reason), 1800);
}
function cloudPayload(action, extra={}){
  const c=cloudCfg();
  return Object.assign({
    action,
    token:c.key,
    clientId:c.clientId,
    deviceName:c.deviceName || '',
    appVersion:getFullState()?.version || 'unknown',
    savedAt:new Date().toISOString()
  }, extra);
}
async function syncSaveToCloud(reason='manual'){
  const c=cloudCfg();
  if(!cloudConnected()){ cloudStatusText('Login first to connect cloud','warn'); return false; }
  if(cloudSyncBusy) return false;
  cloudSyncBusy=true;
  const startedAt = new Date().toISOString();
  c.lastAttemptAt = startedAt;
  c.lastSyncAt = startedAt;
  c.status='Saving to cloud...';
  saveState({skipCloud:true});
  writeCloudMeta(c);
  renderCloudSyncSettings();
  try{
    const payload=cloudPayload('saveState', {reason, state:getFullState()});
    await fetch(c.url, {method:'POST', mode:'no-cors', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(payload)});
    let confirmed = false;
    try{
      await new Promise(r=>setTimeout(r, 1200));
      const info = await cloudJsonp('latestInfo');
      if(info && info.ok && info.savedAt){
        c.lastSyncAt = new Date(info.savedAt).toISOString();
        c.lastBackupId = info.backupId || '';
        c.lastConfirmedAt = new Date(info.savedAt).toISOString();
        c.status = 'Synced to cloud';
        confirmed = true;
      }
    }catch(_){ }
    if(!confirmed){
      c.lastSyncAt=startedAt;
      c.status='Sent to cloud';
    }
    saveState({skipCloud:true});
    writeCloudMeta(c);
    renderCloudSyncSettings();
    // Avoid noisy popups during automatic background sync.
    // Manual Sync Now still shows a toast; auto-sync only updates the header/status text.
    if(reason === 'manual'){
      toast(confirmed ? 'Cloud sync confirmed' : 'Cloud backup sent');
    }
    return true;
  }catch(e){
    c.status='Cloud save failed — saved locally';
    saveState({skipCloud:true});
    writeCloudMeta(c);
    renderCloudSyncSettings();
    toast('Cloud save failed. Local data is still saved.');
    return false;
  }finally{ cloudSyncBusy=false; }
}
function cloudJsonp(action, extra={}){
  return new Promise((resolve,reject)=>{
    const c=cloudCfg();
    if(!cloudConnected()) return reject(new Error('Cloud sync is not connected'));
    const cb='karlaCloudCb_'+Date.now()+'_'+Math.random().toString(36).slice(2);
    const payload=encodeURIComponent(JSON.stringify(cloudPayload(action, extra)));
    const sep=c.url.includes('?')?'&':'?';
    const script=document.createElement('script');
    const timer=setTimeout(()=>{ cleanup(); reject(new Error('Cloud request timed out')); }, 20000);
    function cleanup(){ clearTimeout(timer); delete window[cb]; script.remove(); }
    window[cb]=(data)=>{ cleanup(); resolve(data); };
    script.onerror=()=>{ cleanup(); reject(new Error('Could not contact cloud script')); };
    script.src=`${c.url}${sep}payload=${payload}&callback=${encodeURIComponent(cb)}`;
    document.body.appendChild(script);
  });
}
async function cloudPing(){
  try{
    cloudStatusText('Checking cloud...','warn');
    const res=await cloudJsonp('ping');
    if(!res.ok) throw new Error(res.error||'Ping failed');
    const c = cloudCfg();
    c.status=`Connected · ${res.sheetName||'Google Sheet'}`;
    try{
      const info = await cloudJsonp('latestInfo');
      if(info && info.ok && info.savedAt){
        c.lastSyncAt = new Date(info.savedAt).toISOString();
        c.lastBackupId = info.backupId || c.lastBackupId || '';
        c.lastConfirmedAt = new Date(info.savedAt).toISOString();
        c.status = 'Connected · latest backup found';
      }
    }catch(_){}
    saveState({skipCloud:true});
    writeCloudMeta(c);
    renderCloudSyncSettings();
    toast('Cloud sync connected');
  }
  catch(e){ const c=cloudCfg(); c.status='Connection failed'; saveState({skipCloud:true}); writeCloudMeta(c); renderCloudSyncSettings(); toast(e.message || 'Cloud connection failed'); }
}
async function cloudLoadLatest(){
  try{
    if(!cloudConnected()){ toast('Login first to connect cloud'); return; }
    cloudStatusText('Loading latest cloud backup...','warn');
    const res=await cloudJsonp('loadLatest');
    if(!res.ok) throw new Error(res.error || 'No cloud backup found');
    localStorage.setItem(`${STORAGE_KEY}_before_cloud_restore_${Date.now()}`, JSON.stringify(getFullState(), null, 2));
    replaceState(res.state, {skipCloud:true});
    const cfg = cloudCfg();
    cfg.lastLoadAt=new Date().toISOString();
    cfg.status='Loaded from cloud';
    cfg.needsCloudRestore = false;
    // After a successful restore, auto-sync may safely be enabled again if the checkbox is on.
    writeCloudMeta(cfg);
    saveState({skipCloud:true});
    if(typeof renderAll === 'function') renderAll(); else location.reload();
    renderCloudSyncSettings();
    toast('Loaded latest cloud backup');
  }catch(e){ cloudCfg().status='Cloud load failed'; saveState({skipCloud:true}); renderCloudSyncSettings(); toast(e.message || 'Cloud load failed'); }
}
function downloadCloudSetupState(){
  exportJson();
  toast('Local JSON backup downloaded. Keep this before cloud testing.');
}


function b64UrlEncodeUnicode(str){
  return btoa(unescape(encodeURIComponent(str))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function b64UrlDecodeUnicode(str){
  str = String(str||'').replace(/-/g,'+').replace(/_/g,'/');
  while(str.length % 4) str += '=';
  return decodeURIComponent(escape(atob(str)));
}
function appHasMeaningfulData(){
  const st = (typeof getFullState === 'function') ? getFullState() : {};
  return !!((st.counseling||[]).length || (st.consultations||[]).length || (st.miscellaneous||[]).length || (st.rtmsPatients||[]).length || (st.sessions||[]).length);
}
function applyCloudSetupFromUrl(){
  try{
    const params = new URLSearchParams(location.search || '');
    const setup = params.get('cloudSetup');
    if(!setup) return;
    const data = JSON.parse(b64UrlDecodeUnicode(setup));
    if(!data || !data.url) return;
    const c = cloudCfg();
    c.url = String(data.url || '').trim();
    if(data.key) c.key = String(data.key || '').trim();
    c.autoSync = false; // safety on a new/blank device: restore first, then enable auto-sync.
    c.status = 'Cloud setup imported — restore this device from cloud first';
    c.needsCloudRestore = true;
    saveState({skipCloud:true});
    writeCloudMeta(c);
    if(history && history.replaceState){
      history.replaceState({}, document.title, location.origin + location.pathname + location.hash);
    }
    setTimeout(()=>{
      renderCloudSyncSettings();
      toast('Cloud setup imported. Click Restore this device from Cloud.');
    }, 300);
  }catch(e){
    toast('Could not import cloud setup link');
  }
}
async function copyCloudSetupLink(){
  const c = cloudCfg();
  if(!c.url){ toast('Login first'); return; }
  const link = `${location.origin}${location.pathname}`;
  try{
    await navigator.clipboard.writeText(link);
    toast('App link copied. Login on the other device and restore from cloud.');
  }catch(_){
    prompt('Copy this setup link. Keep it private:', link);
  }
}
function bindCloudSyncSettings(){
  document.getElementById('saveCloudSyncBtn')?.addEventListener('click', saveCloudSyncSettings);
  const manualCloudBackup = ()=>{ saveCloudSyncSettings(); syncSaveToCloud('manual'); };
  document.getElementById('cloudSyncNowBtn')?.addEventListener('click', manualCloudBackup);
  document.getElementById('cloudManualBackupBtn')?.addEventListener('click', manualCloudBackup);
  document.getElementById('cloudLoadBtn')?.addEventListener('click', cloudLoadLatest);
  document.getElementById('cloudPingBtn')?.addEventListener('click', ()=>{ saveCloudSyncSettings(); cloudPing(); });
  document.getElementById('cloudBackupBtn')?.addEventListener('click', downloadCloudSetupState);
  document.getElementById('cloudCopySetupBtn')?.addEventListener('click', copyCloudSetupLink);
  applyCloudSetupFromUrl();
  renderCloudSyncSettings();
}
function fmtDateTime(iso){
  if(!iso) return '';
  const d=new Date(iso); if(isNaN(d)) return iso;
  return d.toLocaleString('en-IN', {day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
}

function fmtShortTime(iso){
  if(!iso) return '';
  const d=new Date(iso); if(isNaN(d)) return '';
  const today=new Date();
  const sameDay=d.toDateString()===today.toDateString();
  return sameDay ? d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) : d.toLocaleDateString('en-IN',{day:'2-digit',month:'short'});
}
function escapeHtml(v){
  return String(v ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
}
