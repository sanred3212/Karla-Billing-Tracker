
function patientKeyFromItem(i){ return String(i.patientId || (i.participants && i.participants[0] && i.participants[0].id) || '').trim(); }
function patientNameFromItem(i){ return String(i.patientName || (i.participants && i.participants[0] && i.participants[0].name) || 'Unknown').trim(); }
function typeForAudit(i){ return i.historyType==='rtmsPayout'?'rtmsPayout':i.historyType; }
function dashboardStatusForTarget(p){ if(p>=100) return '🎉 Target Achieved!'; if(p>=80) return 'Almost there!'; if(p>=50) return 'Halfway through'; return 'Keep going!'; }
function monthCut(key){ return allHistoryItems().filter(i=>monthKey(i.sortDate)===key).reduce((s,i)=>s+number(i.displayPayout),0); }
function allMonthKeys(){
  const keys=new Set(allHistoryItems().map(i=>monthKey(i.sortDate)).filter(Boolean)); keys.add(monthKey(todayISO()));
  return [...keys].sort();
}
function getDailyTarget(){ const t=number(S.monthlyTarget); return t ? t/22 : 0; }
function renderStreak(){
  const dates=[...new Set(allHistoryItems().map(i=>i.sortDate).filter(Boolean))].sort().reverse();
  let streak=0; const d=new Date(todayISO()+'T00:00:00');
  while(true){ const iso=d.toISOString().slice(0,10); if(dates.includes(iso)){ streak++; d.setDate(d.getDate()-1); } else break; }
  const el=document.getElementById('streakBadge'); if(!el) return;
  if(streak>=2){ el.textContent=`🔥 ${streak} day streak`; el.classList.remove('hidden'); } else el.classList.add('hidden');
}
function runDataAudit(){
  const items=allHistoryItems(); const issues=[];
  const dupMap={};
  items.forEach(i=>{ const pid=patientKeyFromItem(i); const k=[pid,i.sortDate,typeForAudit(i)].join('|'); if(pid){ dupMap[k]=dupMap[k]||[]; dupMap[k].push(i); } });
  const dupDetails=Object.entries(dupMap).filter(([,arr])=>arr.length>1).map(([k,arr])=>{
    const [pid,date,type]=k.split('|'); const names=[...new Set(arr.map(patientNameFromItem).filter(Boolean))].join(', ');
    return `${fmtDate(date)} · ${pid}${names?` (${names})`:''} · ${type==='rtmsPayout'?'rTMS Full Settlement':type==='rtms'?'rTMS Payment':sessionLabel(type)} · ${arr.length} entries`;
  });
  if(dupDetails.length) issues.push({level:'red', label:'Possible duplicates (same PID + date + type)', count:dupDetails.length, details:dupDetails});

  const noPayoutItems=items.filter(i=>number(i.displayAmount)>0 && number(i.displayPayout)===0 && i.historyType!=='rtms');
  if(noPayoutItems.length) issues.push({level:'orange', label:'Billed > 0 but payout = 0', count:noPayoutItems.length, details:noPayoutItems.map(i=>`${fmtDate(i.sortDate)} · ${patientKeyFromItem(i)||'No ID'} · ${patientNameFromItem(i)} · ${money(i.displayAmount)} billed`)});

  const overPatients=state.rtmsPatients.filter(p=>totalCollected(p)>number(p.courseFee));
  if(overPatients.length) issues.push({level:'red', label:'rTMS over-collection', count:overPatients.length, details:overPatients.map(p=>`${p.patientId||'No ID'} · ${p.patientName||'Unknown'} · collected ${money(totalCollected(p))} / course fee ${money(p.courseFee)} · excess ${money(totalCollected(p)-number(p.courseFee))}`)});

  const sessOverPatients=state.rtmsPatients.filter(p=>totalSessions(p)>number(p.plannedSessions||6));
  if(sessOverPatients.length) issues.push({level:'orange', label:'Sessions exceeding planned sessions', count:sessOverPatients.length, details:sessOverPatients.map(p=>`${p.patientId||'No ID'} · ${p.patientName||'Unknown'} · ${totalSessions(p)} done / ${number(p.plannedSessions||6)} planned`)});

  const inactivePatients=state.rtmsPatients.filter(p=>p.status==='active' && daysBetween(lastRtmsActivityDate(p),todayISO())>=30);
  if(inactivePatients.length) issues.push({level:'orange', label:'Inactive rTMS 30+ days', count:inactivePatients.length, details:inactivePatients.map(p=>`${p.patientId||'No ID'} · ${p.patientName||'Unknown'} · last activity ${fmtDate(lastRtmsActivityDate(p))} · ${daysBetween(lastRtmsActivityDate(p),todayISO())} days`)});

  const missingItems=items.filter(i=>!patientKeyFromItem(i) && i.historyType!=='misc');
  if(missingItems.length) issues.push({level:'orange', label:'Missing Patient IDs', count:missingItems.length, details:missingItems.map(i=>`${fmtDate(i.sortDate)} · ${patientNameFromItem(i)} · ${i.historyType==='rtmsPayout'?'rTMS Full Settlement':i.historyType==='rtms'?'rTMS Payment':sessionLabel(i.historyType)}`)});

  const by={}; items.filter(i=>i.historyType!=='rtms'&&i.historyType!=='rtmsPayout').forEach(i=>{ const pid=patientKeyFromItem(i); if(!pid) return; by[pid]=by[pid]||{count:0,last:'',name:patientNameFromItem(i)}; by[pid].count++; if(String(i.sortDate)>String(by[pid].last)) by[pid].last=i.sortDate; });
  const ghostDetails=Object.entries(by).filter(([,x])=>x.count>=2 && daysBetween(x.last,todayISO())>=30).map(([pid,x])=>`${pid} · ${x.name} · ${x.count} sessions · last seen ${fmtDate(x.last)} (${daysBetween(x.last,todayISO())} days ago)`);
  if(ghostDetails.length) issues.push({level:'orange', label:'Ghost patients (2+ sessions, not seen in 30+ days)', count:ghostDetails.length, details:ghostDetails});
  state.audit = issues; saveState(); return issues;
}
function renderAudit(){
  const el=document.getElementById('dataAudit'); if(!el) return; const issues=runDataAudit();
  if(!issues.length){ el.innerHTML='<p class="muted">✅ No major data issues found.</p>'; return; }
  el.innerHTML = issues.map((x,idx)=>`
    <div class="audit-box ${x.level}">
      <div class="audit-summary"><b>${x.level==='red'?'🔴':'🟠'} ${escapeHtml(x.label)}</b><span class="audit-chip">${x.count}</span></div>
      <div class="audit-details">
        ${(x.details||[]).slice(0,8).map(d=>`<div class="audit-detail-line">${escapeHtml(d)}</div>`).join('')}
        ${(x.details||[]).length>8?`<div class="audit-more">+${(x.details||[]).length-8} more</div>`:''}
      </div>
    </div>`).join('');
}
function renderDailyThermometer(todayItems){
  const cut=todayItems.reduce((s,i)=>s+number(i.displayPayout),0), target=getDailyTarget(); const pctVal=target?Math.min(100,cut/target*100):(cut?100:0);
  const el=document.getElementById('dailyThermometer'); if(!el) return;
  el.innerHTML=`<h2>Daily Thermometer</h2><div class="thermo-wrap"><div class="thermo-tube"><div class="thermo-fill" style="width:${pctVal}%"></div></div><div class="thermo-val">${money(cut)}${target?` / ${money(target)}`:''}</div></div><p class="muted">Today's cut versus daily target ${target?'(monthly target ÷ 22 working days)':'— set monthly target to enable daily target'}.</p>`;
}
function renderRtmsSummaryMini(){
  const el=document.getElementById('rtmsSummaryMini'); if(!el) return; const active=state.rtmsPatients.filter(p=>p.status==='active');
  if(!active.length){ el.innerHTML='<p class="muted">No active rTMS courses.</p>'; return; }
  el.innerHTML='<div class="mini-list">'+active.map(p=>{ const sp=number(p.plannedSessions||6)?Math.min(100,totalSessions(p)/number(p.plannedSessions||6)*100):0; const pp=rtmsProgress(p); return `<div class="mini-patient"><div class="mini-head"><b>${escapeHtml(p.patientName)}</b><span>${escapeHtml(p.patientId)}</span></div><div class="mini-dual"><span>Sessions</span><div class="mini-track purple"><span style="width:${sp}%"></span></div><b>${totalSessions(p)}/${number(p.plannedSessions||6)}</b></div><div class="mini-dual"><span>Payment</span><div class="mini-track teal"><span style="width:${pp}%"></span></div><b>${pp.toFixed(0)}%</b></div></div>`; }).join('')+'</div>';
}
function renderEodChecklist(todayItems){
  const el=document.getElementById('eodChecklist'); if(!el) return;
  const by={counseling:0, consultation:0, rtms:0, misc:0}; todayItems.forEach(i=>{ if(i.historyType==='rtmsPayout') return; const k=i.historyType==='misc'?'misc':i.historyType; if(by[k]!=null) by[k]++; });
  const billed=todayItems.reduce((s,i)=>s+number(i.displayAmount),0), cut=todayItems.reduce((s,i)=>s+number(i.displayPayout),0), outstanding=state.rtmsPatients.filter(p=>p.status==='active').reduce((s,p)=>s+remainingAmount(p),0);
  el.innerHTML = [
    ['Counseling',by.counseling],['Consultation',by.consultation],['rTMS entries',by.rtms],['Miscellaneous',by.misc],['Today billed',money(billed)],['Today cut',money(cut)],['rTMS outstanding',money(outstanding)],['Backup reminder','Take backup at end of day']
  ].map(([a,b])=>`<div class="eod-row"><span>${a}</span><b>${b}</b></div>`).join('');
}
function renderReferralChart(){
  const el=document.getElementById('referralChart'); if(!el) return; const map={}; const seen={};
  allHistoryItems().forEach(i=>{ const pid=patientKeyFromItem(i); if(!pid) return; const label= referralLabel(i.referralSource, i.referralOther); if(!label || label==='Not specified') return; const key=label+'|'+pid; if(seen[key]) return; seen[key]=1; map[label]=(map[label]||0)+1; });
  const max=Math.max(...Object.values(map),1); el.innerHTML=Object.entries(map).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="ref-row"><span>${escapeHtml(k)}</span><div class="ref-track"><span style="width:${v/max*100}%"></span></div><b>${v}</b></div>`).join('') || '<p class="muted">No patient sources yet.</p>';
}
function heatmapData(){ const data={}; allHistoryItems().forEach(i=>{ const d=i.sortDate; if(!d) return; data[d]=data[d]||{sessions:0,billed:0,cut:0,items:[]}; data[d].sessions += (i.historyType==='rtmsPayout'?0:1); data[d].billed += number(i.displayAmount); data[d].cut += number(i.displayPayout); data[d].items.push(i); }); return data; }
function populateHeatmapControls(){
  const y=document.getElementById('heatmapYear'), m=document.getElementById('heatmapMonth'); if(!y||!m) return;
  const currentYear=new Date().getFullYear(); const years=[...new Set(allHistoryItems().map(i=>String(i.sortDate||'').slice(0,4)).filter(Boolean))]; if(!years.includes(String(currentYear))) years.push(String(currentYear));
  const currentMonth=String(new Date().getMonth()+1).padStart(2,'0');
  const oldY=S.heatmapYear || y.value || String(currentYear);
  y.innerHTML=years.sort().reverse().map(v=>`<option value="${v}">${v}</option>`).join('');
  y.value=years.includes(oldY)?oldY:String(currentYear);
  const oldM=S.heatmapMonth || m.value || currentMonth;
  const names=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  m.innerHTML=names.map((n,i)=>`<option value="${String(i+1).padStart(2,'0')}">${n}</option>`).join('');
  m.value=oldM;
}
function renderCalendarHeatmap(){
  const el=document.getElementById('calendarHeatmap');
  if(!el) return;
  populateHeatmapControls();
  const viewSel=document.getElementById('heatmapView');
  if(!S.heatmapView){ S.heatmapView='month'; }
  if(viewSel) viewSel.value=S.heatmapView;
  const metric=document.getElementById('heatmapMetric').value;
  const view=document.getElementById('heatmapView').value;
  const year=document.getElementById('heatmapYear').value;
  const mon=document.getElementById('heatmapMonth').value;
  document.getElementById('heatmapMonth').style.display=view==='month'?'inline-block':'none';
  const data=heatmapData();
  const dayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  let dates=[];
  if(view==='month'){
    const days=new Date(Number(year),Number(mon),0).getDate();
    for(let d=1; d<=days; d++) dates.push(`${year}-${mon}-${String(d).padStart(2,'0')}`);
    const first=new Date(Number(year),Number(mon)-1,1).getDay();
    const mondayOffset=(first+6)%7;
    const vals=dates.map(d=>number(data[d]?.[metric])); const max=Math.max(...vals,1);
    const heads=dayNames.map(n=>`<div class="heat-day-head">${n}</div>`).join('');
    const blanks=Array.from({length:mondayOffset},()=>'<div class="heat-cell blank"></div>').join('');
    const cells=dates.map(d=>{
      const v=number(data[d]?.[metric]); const lvl=v===0?0:Math.min(4,Math.ceil(v/max*4));
      const val=metric==='sessions'?v:(v?money(v):'');
      return `<button class="heat-cell l${lvl}" data-date="${d}" title="${fmtDate(d)}: ${val}"><b>${Number(d.slice(8))}</b><span>${val}</span></button>`;
    }).join('');
    el.className='calendar-heatmap month-view';
    el.innerHTML=heads+blanks+cells;
  } else {
    for(let mo=1; mo<=12; mo++){ const mm=String(mo).padStart(2,'0'), days=new Date(Number(year),mo,0).getDate(); for(let d=1; d<=days; d++) dates.push(`${year}-${mm}-${String(d).padStart(2,'0')}`); }
    const vals=dates.map(d=>number(data[d]?.[metric])); const max=Math.max(...vals,1);
    const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    el.className='calendar-heatmap year-view';
    const months = monthNames.map((mn,idx)=>{
      const mm=String(idx+1).padStart(2,'0');
      const daysInMonth=new Date(Number(year),idx+1,0).getDate();
      const firstDow=(new Date(Number(year),idx,1).getDay()+6)%7;
      const cells=[];
      for(let i=0;i<firstDow;i++) cells.push('<span class="year-heat-cell blank"></span>');
      for(let d=1; d<=daysInMonth; d++){
        const date=`${year}-${mm}-${String(d).padStart(2,'0')}`;
        const v=number(data[date]?.[metric]); const lvl=v===0?0:Math.min(4,Math.ceil(v/max*4));
        const val=metric==='sessions'?v:(v?money(v):'');
        cells.push(`<button class="year-heat-cell l${lvl}" data-date="${date}" title="${fmtDate(date)}: ${val}"></button>`);
      }
      return `<div class="heat-month"><div class="heat-month-title">${mn}</div><div class="heat-month-grid">${cells.join('')}</div></div>`;
    }).join('');
    el.innerHTML = `<div class="year-heat-layout"><div class="year-day-labels"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div><div class="year-months-row">${months}</div></div>`;
  }
}
function openHeatmapDay(date){
  const data=heatmapData()[date]; const dlg=document.getElementById('heatmapDayDialog'); if(!dlg) return; document.getElementById('heatmapDayTitle').textContent=fmtDate(date); const items=data?.items||[]; document.getElementById('heatmapDaySub').textContent=`${items.length} transaction(s)`;
  document.getElementById('heatmapDayList').innerHTML = items.length ? items.map(i=>`<div class="day-entry"><b>${escapeHtml(patientNameFromItem(i))}</b><div class="muted">${escapeHtml(i.historyType==='rtmsPayout'?'rTMS Full Settlement':i.historyType==='rtms'?'rTMS Payment':sessionLabel(i.historyType))} · ${escapeHtml(patientKeyFromItem(i))}</div><div>${money(i.displayAmount)} billed · ${money(i.displayPayout)} cut</div></div>`).join('') : '<p class="muted">No transactions on this date.</p>';
  dlg.showModal();
}
const ACHIEVEMENTS=[
 ['first_entry','🌱','First Entry','Log your first transaction',()=>allHistoryItems().length>=1],['ten_entries','🔟','10 Entries','Log 10 transactions',()=>allHistoryItems().length>=10],['fifty_entries','🏅','50 Entries','Log 50 transactions',()=>allHistoryItems().length>=50],['first_rtms','🧠','First rTMS','Create an rTMS course',()=>state.rtmsPatients.length>=1],['rtms_settle','✅','Settlement','Complete one rTMS settlement',()=>state.rtmsPatients.some(p=>p.status==='paid')],['target_set','🎯','Target Setter','Set a monthly cut target',()=>number(S.monthlyTarget)>0],['target_hit','🎉','Target Hit','Reach monthly target once',()=>allMonthKeys().some(k=>number(S.monthlyTarget)>0 && monthCut(k)>=number(S.monthlyTarget))],['streak_2','🔥','Two-Day Streak','Log on 2 consecutive days',()=>{ const el=document.getElementById('streakBadge'); return el&&!el.classList.contains('hidden'); }],['ledger_5','👥','5 Patients','Track 5 unique patients',()=>new Set(allHistoryItems().map(patientKeyFromItem).filter(Boolean)).size>=5],['backup_ready','💾','Backup Ready','Use backup/restore system',()=>true],['clean_audit','🧹','Clean Audit','No data-health issues',()=>runDataAudit().length===0 && allHistoryItems().length>0],['big_month','💎','Big Month','Cross ₹1 lakh cut in a month',()=>allMonthKeys().some(k=>monthCut(k)>=100000)]
];
function renderAchievements(){
  S.achievementsUnlocked=S.achievementsUnlocked||{}; let changed=false;
  ACHIEVEMENTS.forEach(a=>{ let ok=false; try{ ok=!!a[4](); }catch(e){} if(ok && !S.achievementsUnlocked[a[0]]){ S.achievementsUnlocked[a[0]]=todayISO(); changed=true; setTimeout(()=>toast(`Achievement unlocked: ${a[2]}`),250); } });
  if(changed) saveState(); const el=document.getElementById('achievementGrid'); if(!el) return;
  el.innerHTML=ACHIEVEMENTS.map(a=>{ const on=!!S.achievementsUnlocked[a[0]]; return `<div class="ach ${on?'unlocked':''}"><div class="ico">${a[1]}</div><b>${escapeHtml(a[2])}</b><span>${escapeHtml(a[3])}</span></div>`; }).join('');
}
function confetti(){
  const layer=document.getElementById('confettiLayer'); if(!layer) return; const colors=['#0ea889','#8b5cf6','#f59e0b','#ef4444','#22c55e']; layer.innerHTML='';
  for(let i=0;i<60;i++){ const d=document.createElement('div'); d.className='confetto'; d.style.left=Math.random()*100+'vw'; d.style.background=colors[i%colors.length]; d.style.animationDelay=(Math.random()*350)+'ms'; layer.appendChild(d); }
  setTimeout(()=>layer.innerHTML='',1800);
}
function maybeCelebrateTarget(cut,target){
  if(!target || cut<target) return; const m=monthKey(todayISO()); S.targetCelebratedMonth=S.targetCelebratedMonth||''; if(S.targetCelebratedMonth!==m){ S.targetCelebratedMonth=m; saveState(); confetti(); toast('🎉 Monthly target achieved!'); }
}
function renderPrTracker(currentKey, cut){
  const el=document.getElementById('prTracker'); if(!el) return; const prev=allMonthKeys().filter(k=>k<currentKey).map(monthCut); const best=Math.max(...prev,0);
  if(cut>0 && cut>best){ el.innerHTML=`🏆 PR Tracker: This month’s cut ${money(cut)} is beating your all-time monthly record${best?` of ${money(best)}`:''}.`; el.classList.remove('hidden'); } else el.classList.add('hidden');
}
function safeDashboardPart(name, fn){ try{ fn(); } catch(e){ const el=document.getElementById(name); if(el) el.innerHTML='<div class="audit-box red"><div class="audit-summary">🔴 Section could not load</div><div class="audit-details"><div class="audit-detail-line">Please share this build back for debugging.</div></div></div>'; } }
function renderDashboard(){
  const m=monthKey(todayISO()); const items=allHistoryItems().filter(i=>monthKey(i.sortDate)===m); const todayItems=allHistoryItems().filter(i=>i.sortDate===todayISO());
  const billed=items.reduce((s,i)=>s+number(i.displayAmount),0), cut=items.reduce((s,i)=>s+number(i.displayPayout),0);
  const counselingCut=items.filter(i=>i.historyType==='counseling').reduce((s,i)=>s+number(i.displayPayout),0);
  const consultCut=items.filter(i=>i.historyType==='consultation').reduce((s,i)=>s+number(i.displayPayout),0);
  const miscCut=items.filter(i=>i.historyType==='misc').reduce((s,i)=>s+number(i.displayPayout),0);
  const rtmsPayoutCut=items.filter(i=>i.historyType==='rtmsPayout').reduce((s,i)=>s+number(i.displayPayout),0);
  const pendingRemaining=state.rtmsPatients.filter(p=>p.status==='active').reduce((s,p)=>s+remainingAmount(p),0);
  document.getElementById('metricGrid').innerHTML = [
    ['This Month Billed', money(billed), `${items.length} entries`, 'dark'], ['My Cut', money(cut), 'tracks target percentage', 'green'], ['Non-rTMS Cut', money(counselingCut+consultCut+miscCut), 'counseling + consult + misc', ''], ['rTMS Settled Cut', money(rtmsPayoutCut), 'full settlements only', 'amber']
  ].map(([l,v,p,c])=>`<div class="metric ${c}"><label>${l}</label><div class="value">${v}</div><p>${p}</p></div>`).join('');
  const target=number(S.monthlyTarget); const perc=target?Math.min(100,cut/target*100):0; document.getElementById('monthlyTarget').value=target||''; if(typeof formatCommaInput==='function') formatCommaInput(document.getElementById('monthlyTarget'));
  document.getElementById('targetProgress').innerHTML = target ? `<div class="bar"><span style="width:${perc}%"></span></div><p style="margin-top:7px;color:rgba(255,255,255,.78)">${money(cut)} of ${money(target)} (${perc.toFixed(0)}%)</p><div class="status-line">${dashboardStatusForTarget(perc)}</div>` : '<p style="color:rgba(255,255,255,.78)">Set a target to track monthly cut progress.</p>';
  maybeCelebrateTarget(cut,target); renderPrTracker(m,cut); safeDashboardPart('dailyThermometer',()=>renderDailyThermometer(todayItems));
  const by={}; items.forEach(i=>{ const k=i.historyType==='counseling'?sessionLabel(i.sessionType)+' '+sourceLabel(i.source):i.historyType==='consultation'?'Consultation':i.historyType==='misc'?'Miscellaneous':(i.historyType==='rtmsPayout'?'rTMS Full Settlement':'rTMS Payment'); by[k]=(by[k]||0)+number(i.displayAmount); }); const max=Math.max(...Object.values(by),1);
  document.getElementById('monthBreakdown').innerHTML = Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="chart-row"><span>${escapeHtml(k)}</span><div class="chart-track"><span style="width:${v/max*100}%"></span></div><b>${money(v)}</b></div>`).join('') || '<p class="muted">No entries this month.</p>';
  document.getElementById('pipelineBox').innerHTML = `<div class="pipeline-total">${money(pendingRemaining)}</div><p class="muted">Sum of all active rTMS remaining balances.</p>`;
  safeDashboardPart('rtmsAwaitingCollection',renderRtmsAwaitingCollection);
  safeDashboardPart('rtmsSummaryMini',renderRtmsSummaryMini);
  safeDashboardPart('eodChecklist',()=>renderEodChecklist(todayItems));
  safeDashboardPart('referralChart',renderReferralChart);
  safeDashboardPart('calendarHeatmap',renderCalendarHeatmap);
  safeDashboardPart('dataAudit',renderAudit);
  renderStreak(); renderAchievements();
}

function renderRtmsAwaitingCollection(){
  const el=document.getElementById('rtmsAwaitingCollection'); if(!el) return;
  const patients=state.rtmsPatients.filter(p=>p.status==='active').sort((a,b)=>remainingAmount(b)-remainingAmount(a));
  if(!patients.length){ el.innerHTML='<div class="empty-mini"><i class="ti ti-circle-check"></i><span>No active rTMS courses awaiting collection.</span></div>'; return; }
  el.innerHTML=patients.map(p=>{
    const paid=totalCollected(p), fee=number(p.courseFee), rem=Math.max(0,fee-paid), payPerc=fee?Math.min(100,paid/fee*100):0;
    const done=totalSessions(p), planned=number(p.plannedSessions)||6, sessPerc=planned?Math.min(100,done/planned*100):0;
    return `<div class="await-row">
      <div class="await-main"><b>${escapeHtml(p.patientName||p.name||'Unnamed')}</b><span>${escapeHtml(p.patientId||'No ID')} · Course #${p.courseNo||1}</span></div>
      <div class="await-bars">
        <div class="mini-progress"><i class="ti ti-calendar-check"></i><div class="progress"><span style="width:${sessPerc}%"></span></div><em>${done}/${planned}</em></div>
        <div class="mini-progress"><i class="ti ti-currency-rupee"></i><div class="progress teal"><span style="width:${payPerc}%"></span></div><em>${money(rem)} due</em></div>
      </div>
    </div>`;
  }).join('');
}

function renderAll(){ renderDashboard(); renderRtmsSelect(); renderRtmsPage(); renderHistory(); if(typeof renderRecycleBin==='function') renderRecycleBin(); if(typeof renderLedger==='function') renderLedger(); renderSettings(); renderAchievements(); if(typeof renderCloudSyncSettings==='function') renderCloudSyncSettings(); if(typeof setupCommaNumberInputs==='function') setupCommaNumberInputs(document); }
function showPage(name, btn){ document.querySelectorAll('.page').forEach(p=>p.classList.remove('active')); document.getElementById(`page-${name}`).classList.add('active'); document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active')); (btn || document.querySelector(`.tab[data-page="${name}"]`))?.classList.add('active'); if(name==='history') renderHistory(); if(name==='recycle' && typeof renderRecycleBin==='function') renderRecycleBin(); if(name==='ledger' && typeof renderLedger==='function') renderLedger(); if(name==='rtms') renderRtmsPage(); if(name==='dashboard') renderDashboard(); if(name==='settings') renderAchievements(); }
function showLogForm(kind){
  setupReferralFields(document);

  document.querySelectorAll('.choice').forEach(b=>b.classList.toggle('active', b.dataset.log===kind));
  document.querySelectorAll('.log-form').forEach(f=>f.classList.add('hidden'));
  const id = kind==='counseling'?'counselingForm':kind==='consultation'?'consultationForm':kind==='misc'?'miscForm':'rtmsForm';
  document.getElementById(id).classList.remove('hidden');
  if(kind==='rtms' && typeof setRtmsLogMode === 'function') setRtmsLogMode('choose');
}
function setRtmsLogMode(mode){
  const panel=document.getElementById('rtmsExistingEntry');
  const newBtn=document.getElementById('rtmsLogNewPatient');
  const existingBtn=document.getElementById('rtmsLogExistingPatient');
  newBtn?.classList.toggle('active', mode==='new');
  existingBtn?.classList.toggle('active', mode==='existing');
  if(panel) panel.classList.toggle('hidden', mode!=='existing');
  if(mode==='existing'){
    renderRtmsSelect();
    document.querySelector('#rtmsForm [name="rtmsPatient"]')?.focus();
  }
}
function setTodayDefaults(){ document.querySelectorAll('input[type="date"]').forEach(i=>{ if(!i.value) i.value=todayISO(); }); }
function wire(){
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page,b)));
  setupReferralFields(document);

  document.querySelectorAll('.choice').forEach(b=>b.addEventListener('click',()=>showLogForm(b.dataset.log)));

  document.getElementById('counselingForm').addEventListener('submit', saveCounseling);
  attachBillingCalculator(document.getElementById('counselingForm'), updateCounselPreview);
  document.querySelector('#counselingForm [name="subtype"]').addEventListener('change', ()=>{ updateCounselParticipants(); fillCounselDefaultRate(true); });
  document.getElementById('counselParticipants').addEventListener('input', updateCounselPreview);
  document.getElementById('counselParticipants').addEventListener('input', ()=>wireParticipantPhoneAutofill(document.getElementById('counselParticipants')));
  document.getElementById('addCounselParticipant').addEventListener('click', addCounselParticipant);

  document.getElementById('consultationForm').addEventListener('submit', saveConsultation);
  attachBillingCalculator(document.getElementById('consultationForm'), updateConsultPreview);
  attachPhoneAutofill(document.querySelector('#consultationForm [name="patientId"]'), document.querySelector('#consultationForm [name="patientName"]'), document.querySelector('#consultationForm [name="phone"]'), document.querySelector('#consultationForm [name="email"]'), document.querySelector('#consultationForm [name="age"]'), document.querySelector('#consultationForm [name="genderAtBirth"]'));

  document.getElementById('miscForm').addEventListener('submit', saveMisc);
  document.querySelector('#miscForm [name="category"]').addEventListener('change',()=>{ toggleMiscOther(); fillMiscDefault(true); });
  attachBillingCalculator(document.getElementById('miscForm'), updateMiscPreview);
  attachPhoneAutofill(document.querySelector('#miscForm [name="patientId"]'), document.querySelector('#miscForm [name="patientName"]'), document.querySelector('#miscForm [name="phone"]'), document.querySelector('#miscForm [name="email"]'), document.querySelector('#miscForm [name="age"]'), document.querySelector('#miscForm [name="genderAtBirth"]'));
  document.querySelector('#miscForm [name="otherText"]').addEventListener('input', updateMiscPreview);

  document.getElementById('rtmsForm').addEventListener('submit', saveRtmsEntry);
  document.querySelector('#rtmsForm [name="rtmsPatient"]')?.addEventListener('change', ()=>{ renderRtmsSessionGrid(); updateRtmsPreview(); });
  document.querySelector('#rtmsForm [name="amount"]')?.addEventListener('input', updateRtmsPreview);
  document.getElementById('newRtmsBtn')?.addEventListener('click',()=>openRtmsDialog());
  document.getElementById('rtmsLogNewPatient')?.addEventListener('click',()=>{ setRtmsLogMode('new'); openRtmsDialog(); });
  document.getElementById('rtmsLogExistingPatient')?.addEventListener('click',()=>setRtmsLogMode('existing'));
  document.getElementById('rtmsPatientForm').addEventListener('submit', saveRtmsPatientFromForm);
  attachPhoneAutofill(document.querySelector('#rtmsPatientForm [name="patientId"]'), document.querySelector('#rtmsPatientForm [name="patientName"]'), document.querySelector('#rtmsPatientForm [name="phone"]'), document.querySelector('#rtmsPatientForm [name="email"]'), document.querySelector('#rtmsPatientForm [name="age"]'), document.querySelector('#rtmsPatientForm [name="genderAtBirth"]')); document.getElementById('cancelRtmsPatient').addEventListener('click',()=>document.getElementById('rtmsDialog').close());
  document.querySelector('#rtmsPatientForm [name="source"]').addEventListener('change',()=>{ updateRtmsPatientDefaults.force=true; updateRtmsPatientDefaults(); updateRtmsPatientDefaults.force=false; });
  ['courseFee','plannedSessions'].forEach(n=>document.querySelector(`#rtmsPatientForm [name="${n}"]`).addEventListener('input', updateRtmsPatientDefaults));
  document.querySelector('#rtmsPatientForm [name="totalPayout"]')?.addEventListener('input', e=>{ e.target.dataset.manual = '1'; updateRtmsPatientDefaults(); });
  document.querySelector('#rtmsPatientForm [name="baselineRmt"]')?.addEventListener('input', updateRtmsClinicalDerivedFields);
  document.querySelector('#rtmsPatientForm [name="targetIntensity"]')?.addEventListener('input', e=>{ e.target.dataset.manual = e.target.value ? '1' : '0'; });
  document.querySelector('#rtmsPatientForm [name="protocolPreset"]')?.addEventListener('change', applyRtmsProtocolPreset);
  document.getElementById('rtmsInstallmentForm')?.addEventListener('submit', saveRtmsInstallmentEdit);
  document.getElementById('cancelRtmsInstallment')?.addEventListener('click',()=>document.getElementById('rtmsInstallmentDialog').close());
  document.getElementById('rtmsMigrationForm')?.addEventListener('submit', saveRtmsMigration);
  document.querySelector('#rtmsMigrationForm [name="newSource"]')?.addEventListener('change', updateRtmsMigrationPreview);
  document.getElementById('cancelRtmsMigration')?.addEventListener('click',()=>document.getElementById('rtmsMigrationDialog').close());
  ['rtmsSearch','rtmsStatusFilter'].forEach(id=>document.getElementById(id).addEventListener('input',renderRtmsPage));

  ['historyMonth','historyType','historySearch'].forEach(id=>{
    const el=document.getElementById(id);
    if(!el) return;
    el.addEventListener('input',()=>{ if(id==='historyMonth') el.dataset.userTouched='1'; renderHistory(); });
    el.addEventListener('change',()=>{ if(id==='historyMonth') el.dataset.userTouched='1'; renderHistory(); });
  });
  ['ledgerSearch','ledgerSort'].forEach(id=>document.getElementById(id)?.addEventListener('input',renderLedger));
  document.getElementById('editForm').addEventListener('submit', saveEditEntry);
  document.getElementById('ratesTopBtn').addEventListener('click', openRatesModal);
  document.getElementById('cutsTopBtn').addEventListener('click', openCutsModal);
  document.getElementById('closeRatesDialog').addEventListener('click', ()=>document.getElementById('ratesDialog').close());
  document.getElementById('closeCutsDialog').addEventListener('click', ()=>document.getElementById('cutsDialog').close());
  document.getElementById('saveModalRatesBtn').addEventListener('click', ()=>{ saveRates(); document.getElementById('ratesDialog').close(); });
  document.getElementById('saveModalCutsBtn').addEventListener('click', ()=>{ saveCuts(); document.getElementById('cutsDialog').close(); });
  document.getElementById('saveRatesBtn').addEventListener('click', saveRates); document.getElementById('saveCutsBtn').addEventListener('click', saveCuts); document.getElementById('saveAppearanceBtn')?.addEventListener('click', saveAppearance); document.getElementById('themePalette')?.addEventListener('change', ()=>{ if(typeof choosePalette==='function') choosePalette(document.getElementById('themePalette').value); }); document.getElementById('palettePreview')?.addEventListener('click', e=>{ const b=e.target.closest('[data-theme-choice]'); if(b && typeof choosePalette==='function') choosePalette(b.dataset.themeChoice); }); document.getElementById('saveTemplatesBtn')?.addEventListener('click', saveMessageTemplates); document.getElementById('savePrivacyBtn').addEventListener('click', savePrivacy);
  document.getElementById('monthlyTarget').addEventListener('input', e=>{S.monthlyTarget=number(e.target.value); saveState(); renderDashboard();});
  document.getElementById('backupBtn').addEventListener('click',exportJson); document.getElementById('restoreBtn').addEventListener('click',()=>document.getElementById('restoreFile').click()); document.getElementById('restoreFile').addEventListener('change',async e=>{ if(e.target.files[0]){ await importJsonFile(e.target.files[0]); renderAll(); toast('Backup restored'); }});
  document.getElementById('exportReportBtn').addEventListener('click',openExportReportDialog); document.getElementById('closeExportReportDialog')?.addEventListener('click',()=>document.getElementById('exportReportDialog').close()); document.getElementById('cancelExportReport')?.addEventListener('click',()=>document.getElementById('exportReportDialog').close()); document.getElementById('exportReportForm')?.addEventListener('submit',e=>{ e.preventDefault(); exportEmployerHtmlReport(); });
  document.getElementById('clearDemoBtn').addEventListener('click', async ()=>{
    const ok = await confirmAction({
      title:'<i class="ti ti-alert-triangle"></i> Clear all data?',
      message:'This will clear the current workspace and move a full snapshot to Recycle Bin.',
      details:'Use this only if you intentionally want to reset the app on this device.',
      okText:'<i class="ti ti-trash-x"></i> Clear all data'
    });
    if(!ok) return;
    historyUndoSnapshot = clone(state); if(typeof recycleDeletedItem==='function') recycleDeletedItem('fullBackup','Full workspace cleared', clone(state)); resetState(); renderAll(); if(typeof showUndoBar==='function') showUndoBar('All data cleared'); toast('All data cleared. Use Undo to restore, or restore a JSON backup.');
  });
  document.getElementById('lockNowBtn').addEventListener('click',showLock); document.getElementById('unlockBtn').addEventListener('click',unlock); document.getElementById('pinInput').addEventListener('keydown',e=>{ if(e.key==='Enter') unlock(); else setTimeout(updatePinDots,0); }); document.getElementById('pinInput').addEventListener('input',()=>{ document.getElementById('pinInput').value=document.getElementById('pinInput').value.replace(/\D/g,'').slice(0,4); updatePinDots(); }); document.getElementById('recoverBtn').addEventListener('click',recoverHint); document.getElementById('revealPinBtn')?.addEventListener('click',revealPinFromEmail); document.querySelectorAll('[data-pin-key]').forEach(b=>b.addEventListener('click',()=>addPinDigit(b.dataset.pinKey))); document.querySelector('[data-pin-back]')?.addEventListener('click',backPinDigit); document.querySelector('[data-pin-clear]')?.addEventListener('click',clearPinInput);
  ['heatmapMetric','heatmapView','heatmapYear','heatmapMonth'].forEach(id=>document.getElementById(id)?.addEventListener('input',()=>{
    S.heatmapView=document.getElementById('heatmapView')?.value || 'month';
    S.heatmapYear=document.getElementById('heatmapYear')?.value || String(new Date().getFullYear());
    S.heatmapMonth=document.getElementById('heatmapMonth')?.value || String(new Date().getMonth()+1).padStart(2,'0');
    saveState(); renderCalendarHeatmap();
  }));
  document.getElementById('calendarHeatmap')?.addEventListener('click',e=>{ const b=e.target.closest('.heat-cell,.year-heat-cell'); if(b && b.dataset.date) openHeatmapDay(b.dataset.date); });
  document.getElementById('closeHeatmapDay')?.addEventListener('click',()=>document.getElementById('heatmapDayDialog').close());
  document.getElementById('closeRtmsChartBtn')?.addEventListener('click', closeRtmsChart);
  document.getElementById('printRtmsChartBtn')?.addEventListener('click', printRtmsChart);
  wireMessagePicker();
  window.addEventListener('mousemove',bumpLockTimer); window.addEventListener('keydown',bumpLockTimer); window.addEventListener('click',bumpLockTimer);
}
document.addEventListener('DOMContentLoaded',()=>{ if(typeof applyTheme==='function') applyTheme(); wire(); if(typeof bindKarlaLogin==='function') bindKarlaLogin(); if(typeof bindCloudSyncSettings==='function') bindCloudSyncSettings(); if(typeof setupCommaNumberInputs==='function') setupCommaNumberInputs(document); if(typeof startCommaNumberObserver==='function') startCommaNumberObserver(); setTodayDefaults(); if(typeof syncAllRtmsInstallments==='function') { syncAllRtmsInstallments({recheck:true}); saveState(); } updateCounselParticipants(); wireParticipantPhoneAutofill(document.getElementById('counselParticipants')); fillCounselDefaultRate(); fillConsultDefault(); fillMiscDefault(); renderAll(); setupLockTimer(); if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{}); });
