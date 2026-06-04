function monthlySummary(month){
  const items=allHistoryItems().filter(i=>month==='all'||monthKey(i.sortDate)===month);
  return {
    items,
    counseling:items.filter(i=>i.historyType==='counseling'),
    consultations:items.filter(i=>i.historyType==='consultation'),
    misc:items.filter(i=>i.historyType==='misc'),
    rtmsEntries:items.filter(i=>i.historyType==='rtms'),
    rtmsPayouts:items.filter(i=>i.historyType==='rtmsPayout'),
    billed:items.reduce((s,i)=>s+number(i.displayAmount),0),
    cut:items.reduce((s,i)=>s+number(i.displayPayout),0)
  };
}
function esc(x){ return String(x??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function exportMonthLabel(month){ return month==='all' ? 'All months' : formatMonth(month); }
function reportTypeLabel(i){
  if(i.historyType==='rtms') return 'rTMS Payment';
  if(i.historyType==='rtmsPayout') return 'rTMS Full Settlement';
  if(i.historyType==='misc') return 'Miscellaneous';
  return sessionLabel(i.historyType);
}

function reportCategoryLabel(i){
  const src = i?.source || '';
  if(i.historyType === 'counseling') return src === 'own' ? 'Own Counseling' : 'Clinic Counseling';
  if(i.historyType === 'consultation') return 'Consultation';
  if(i.historyType === 'misc') return 'Miscellaneous';
  if(i.historyType === 'rtms' || i.historyType === 'rtmsPayout'){
    if(src === 'own') return 'rTMS Own';
    if(src === 'clinic_jubilee') return 'rTMS Jubilee Hills';
    if(src === 'clinic_kukatpally') return 'rTMS Kukatpally';
    return 'rTMS Clinic';
  }
  return reportTypeLabel(i);
}
function reportServiceLabel(i){
  if(i.historyType === 'counseling') return sessionLabel(i.sessionType);
  if(i.historyType === 'consultation') return 'Consultation';
  if(i.historyType === 'misc') return miscLabel(i.miscCategory, i.miscOther);
  if(i.historyType === 'rtms') return 'rTMS Payment';
  if(i.historyType === 'rtmsPayout') return 'rTMS Full Settlement';
  return reportTypeLabel(i);
}
function categorySortKey(category){
  const order=['Own Counseling','Clinic Counseling','Consultation','rTMS Own','rTMS Jubilee Hills','rTMS Kukatpally','rTMS Clinic','Miscellaneous'];
  const idx=order.indexOf(category);
  return idx === -1 ? 999 : idx;
}
function summarizeByCategory(items){
  const map = new Map();
  items.forEach(i=>{
    const category = reportCategoryLabel(i);
    if(!map.has(category)) map.set(category, {Category:category, Entries:0, Billed:0, 'My Payout':0});
    const row=map.get(category);
    row.Entries += 1;
    row.Billed += number(i.displayAmount);
    row['My Payout'] += number(i.displayPayout);
  });
  return Array.from(map.values()).sort((a,b)=>categorySortKey(a.Category)-categorySortKey(b.Category) || a.Category.localeCompare(b.Category)).map(r=>({
    'Category':r.Category,
    'Entries':r.Entries,
    'Billed':money(r.Billed),
    'My Payout':money(r['My Payout'])
  }));
}

function rowCells(row, headers){ return headers.map(h=>`<td>${esc(row[h]??'')}</td>`).join(''); }
function reportTable(title, rows, headers, subtitle=''){
  return `<section class="report-section"><div class="section-title"><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(r=>`<tr>${rowCells(r,headers)}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="empty-cell">No data for this month</td></tr>`}</tbody></table></section>`;
}

function categoryCssClass(category){
  if(category==='Own Counseling') return 'cat-own';
  if(category==='Clinic Counseling') return 'cat-clinic';
  if(category==='Consultation') return 'cat-consult';
  if(category==='rTMS Own') return 'cat-rtms-own';
  if(category==='rTMS Jubilee Hills') return 'cat-rtms-jubilee';
  if(category==='rTMS Kukatpally') return 'cat-rtms-kukatpally';
  if(category==='Miscellaneous') return 'cat-misc';
  return 'cat-default';
}
function categoryIcon(category){
  if(category==='Own Counseling') return '💬';
  if(category==='Clinic Counseling') return '🏥';
  if(category==='Consultation') return '🩺';
  if(category==='rTMS Own') return '🧠';
  if(category==='rTMS Jubilee Hills') return '📍';
  if(category==='rTMS Kukatpally') return '📍';
  if(category==='Miscellaneous') return '🧾';
  return '•';
}
function categoryCards(rows){
  return `<section class="category-overview"><div class="section-title soft"><h2>Colour-coded payout categories</h2><p>Quick category-wise view for employer review.</p></div><div class="category-grid">${rows.length?rows.map(r=>`<div class="category-card ${categoryCssClass(r.Category)}"><div class="cat-head"><span class="cat-icon">${categoryIcon(r.Category)}</span><span>${esc(r.Category)}</span></div><div class="cat-money">${esc(r['My Payout'])}</div><div class="cat-sub"><span>${esc(String(r.Entries))} entries</span><span>Billed ${esc(r.Billed)}</span></div></div>`).join(''):`<div class="empty-card">No payout categories for this month</div>`}</div></section>`;
}
function groupedPayoutSections(items){
  const groups = new Map();
  items.forEach(i=>{
    const cat=reportCategoryLabel(i);
    if(!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(i);
  });
  const order=Array.from(groups.keys()).sort((a,b)=>categorySortKey(a)-categorySortKey(b) || a.localeCompare(b));
  if(!order.length) return reportTable('Grouped Payout Details', [], ['Date','Service','Patient ID','Name','Billed','My Payout'], 'No payout items for this period.');
  return order.map(cat=>{
    const arr=groups.get(cat).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)) || String(a.patientName||'').localeCompare(String(b.patientName||'')));
    const totalBilled=arr.reduce((s,i)=>s+number(i.displayAmount),0);
    const totalPayout=arr.reduce((s,i)=>s+number(i.displayPayout),0);
    const rows=arr.map(i=>({
      'Date':fmtDate(i.date),
      'Service':reportServiceLabel(i),
      'Patient ID':i.patientId||'',
      'Name':i.patientName||'',
      'Phone':displayPhone(i.phone||''),
      'Billed':money(i.displayAmount),
      'Cut %':i.cutPercent?`${number(i.cutPercent).toFixed(2)}%`:'',
      'My Payout':money(i.displayPayout),
      'Notes':i.notes||''
    }));
    return `<section class="report-section category-section ${categoryCssClass(cat)}"><div class="section-title category-title"><div><h2><span>${categoryIcon(cat)}</span> ${esc(cat)}</h2><p>${arr.length} entries · Billed ${esc(money(totalBilled))} · Payout ${esc(money(totalPayout))}</p></div><div class="section-total">${esc(money(totalPayout))}</div></div><table><thead><tr>${['Date','Service','Patient ID','Name','Phone','Billed','Cut %','My Payout','Notes'].map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${rowCells(r,['Date','Service','Patient ID','Name','Phone','Billed','Cut %','My Payout','Notes'])}</tr>`).join('')}</tbody></table></section>`;
  }).join('');
}
function rtmsGroupedByCategorySection(rows, title, headers, subtitle){
  const groups=new Map();
  rows.forEach(r=>{
    const cat=r.Category||'rTMS';
    if(!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(r);
  });
  const cats=Array.from(groups.keys()).sort((a,b)=>categorySortKey(a)-categorySortKey(b)||a.localeCompare(b));
  if(!cats.length) return reportTable(title, [], headers, subtitle);
  return `<section class="report-section"><div class="section-title"><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div>${cats.map(cat=>`<div class="mini-group ${categoryCssClass(cat)}"><div class="mini-title"><span>${categoryIcon(cat)} ${esc(cat)}</span><span>${groups.get(cat).length} entries</span></div><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${groups.get(cat).map(r=>`<tr>${rowCells(r,headers)}</tr>`).join('')}</tbody></table></div>`).join('')}</section>`;
}
function availableExportMonths(){
  const months = distinctMonths();
  if(!months.includes(monthKey(todayISO()))) months.unshift(monthKey(todayISO()));
  return months;
}
function openExportReportDialog(){
  const sel=document.getElementById('exportReportMonth');
  if(!sel) return;
  const current = document.getElementById('historyMonth')?.value || monthKey(todayISO());
  sel.innerHTML = availableExportMonths().map(m=>`<option value="${esc(m)}">${esc(formatMonth(m))}</option>`).join('');
  if(current && current !== 'all' && Array.from(sel.options).some(o=>o.value===current)) sel.value=current;
  else sel.value=monthKey(todayISO());
  document.getElementById('exportReportDialog')?.showModal();
}
function exportEmployerHtmlReport(){
  const month=document.getElementById('exportReportMonth')?.value || monthKey(todayISO());
  const summary=monthlySummary(month);
  const payoutItems=summary.items.filter(i=>i.historyType!=='rtms' && number(i.displayPayout)>0);
  const rtmsPayments=summary.rtmsEntries;
  const rtmsSettlements=summary.rtmsPayouts;
  const byCategory=summarizeByCategory(payoutItems);
  const rtmsInstallByLocation=summarizeByCategory(rtmsPayments).map(r=>({ ...r, 'My Payout':'₹0' }));
  const payoutRows=payoutItems
    .slice()
    .sort((a,b)=>categorySortKey(reportCategoryLabel(a))-categorySortKey(reportCategoryLabel(b)) || String(a.date).localeCompare(String(b.date)))
    .map(i=>({
      'Category':reportCategoryLabel(i),'Date':fmtDate(i.date),'Service':reportServiceLabel(i),'Patient ID':i.patientId||'','Name':i.patientName||'',
      'Phone':displayPhone(i.phone||''),'Source':sourceLabel(i.source),'Billed':money(i.displayAmount),'Cut %':i.cutPercent?`${number(i.cutPercent).toFixed(2)}%`:'','My Payout':money(i.displayPayout),'Notes':i.notes||''
    }));
  const rtmsSettleRows=rtmsSettlements.map(i=>({
    'Category':reportCategoryLabel(i),'Date':fmtDate(i.date),'Patient ID':i.patientId||'','Name':i.patientName||'','Source':sourceLabel(i.source),'Course Fee':money(i.displayAmount),'My Payout':money(i.displayPayout),'Sessions':i.sessions||'','Notes':i.notes||'Full course settlement'
  }));
  const rtmsPayRows=rtmsPayments.map(i=>({
    'Category':reportCategoryLabel(i),'Date':fmtDate(i.date),'Patient ID':i.patientId||'','Name':i.patientName||'','Source':sourceLabel(i.source),'Amount Collected':money(i.displayAmount),'Sessions Logged':(i.sessionNumbers||[]).join(', ') || i.sessions || '','My Payout':'₹0','Notes':i.notes||''
  }));
  const activeRtms=(state.rtmsPatients||[]).filter(p=>p.status==='active').map(p=>({
    'Category':p.source==='own'?'rTMS Own':p.source==='clinic_jubilee'?'rTMS Jubilee Hills':p.source==='clinic_kukatpally'?'rTMS Kukatpally':'rTMS Clinic','Patient ID':p.patientId,'Name':p.patientName,'Source':sourceLabel(p.source),'Course #':p.courseNo||1,'Course Fee':money(p.courseFee),'Collected':money(totalCollected(p)),'Remaining':money(remainingAmount(p)),'Sessions':`${totalSessions(p)} / ${p.plannedSessions||6}`,'Expected Payout on Settlement':money(calculateRtmsPayoutForPatient(p))
  }));
  const overview=[
    {'Metric':'Report Month','Value':exportMonthLabel(month)},
    {'Metric':'Generated On','Value':fmtDate(todayISO())},
    {'Metric':'Total Billed / Collected this month','Value':money(summary.billed)},
    {'Metric':'Total My Payout claim for this month','Value':money(summary.cut)},
    {'Metric':'Payout entries','Value':payoutItems.length},
    {'Metric':'rTMS payment installments, payout ₹0','Value':rtmsPayments.length},
    {'Metric':'rTMS full settlements','Value':rtmsSettlements.length}
  ];
  const css=`<style>
    :root{--teal:#0d3b35;--teal2:#1a6b5a;--mint:#e8f5f1;--line:#cbe5df;--red:#b83b32;--amber:#fff7e8;--text:#172b2a;--purple:#6d5bd0;--rose:#b83b68;--blue:#2369a8;--green:#1e7a4a;--orange:#c46718;}
    *{box-sizing:border-box} body{font-family:Segoe UI,Inter,Arial,sans-serif;color:var(--text);margin:0;background:linear-gradient(180deg,#f0f7f5,#fff);line-height:1.35}.wrap{max-width:1180px;margin:0 auto;padding:28px}.toolbar{display:flex;justify-content:flex-end;margin-bottom:10px}.print-btn{border:1px solid var(--line);background:#fff;color:var(--teal);border-radius:10px;padding:8px 14px;font-weight:600;cursor:pointer}.hero{background:linear-gradient(135deg,var(--teal),var(--teal2));color:#fff;border-radius:22px;padding:24px 28px;margin-bottom:18px;display:flex;justify-content:space-between;gap:18px;align-items:flex-start;box-shadow:0 16px 40px rgba(13,59,53,.22)}.hero h1{margin:0 0 8px;font-size:27px;letter-spacing:-.02em}.hero p{margin:3px 0;color:rgba(255,255,255,.84)}.hero-badge{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.25);border-radius:16px;padding:14px 18px;text-align:right;min-width:250px}.hero-badge strong{font-size:27px;display:block}.notice{background:linear-gradient(135deg,#fff8e6,#fff1c9);border:1px solid #edc777;border-radius:14px;padding:12px 16px;margin:16px 0;color:#6d4b14}.summary-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:18px 0}.summary-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 16px;box-shadow:0 8px 28px rgba(13,59,53,.08);position:relative;overflow:hidden}.summary-card:before{content:'';position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--teal2)}.summary-card.payout:before{background:var(--green)}.summary-card.billed:before{background:var(--blue)}.summary-card.entries:before{background:var(--purple)}.summary-card.rtms:before{background:var(--rose)}.summary-card .label{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#607a75;font-weight:700}.summary-card .value{font-size:22px;font-weight:800;color:var(--teal);margin-top:5px}.category-overview,.report-section{background:#fff;border:1px solid var(--line);border-radius:18px;margin:18px 0;overflow:hidden;box-shadow:0 8px 28px rgba(13,59,53,.06)}.section-title{padding:14px 16px;background:var(--mint);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:12px}.section-title.soft{display:block}.section-title h2{margin:0;color:var(--teal);font-size:18px}.section-title p{margin:4px 0 0;color:#607a75;font-size:13px}.category-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:14px}.category-card{border-radius:16px;padding:14px;border:1px solid var(--line);background:#f8fcfb}.cat-head{display:flex;gap:8px;align-items:center;font-size:13px;font-weight:700;color:#203b38}.cat-icon{width:28px;height:28px;border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;border:1px solid rgba(0,0,0,.06)}.cat-money{font-size:21px;font-weight:800;margin-top:10px}.cat-sub{display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:11px;color:#607a75}.cat-own{--cat:#1e7a4a;--catbg:#eaf5ef}.cat-clinic{--cat:#2369a8;--catbg:#e9f3ff}.cat-consult{--cat:#7b2d8b;--catbg:#f4e9ff}.cat-rtms-own{--cat:#993556;--catbg:#fbeaf0}.cat-rtms-jubilee{--cat:#b23a73;--catbg:#fff0f6}.cat-rtms-kukatpally{--cat:#c46718;--catbg:#fff3e0}.cat-misc{--cat:#a76a00;--catbg:#fff8e6}.cat-default{--cat:#1a6b5a;--catbg:#eef8f5}.category-card,.mini-group{background:var(--catbg);border-color:color-mix(in srgb,var(--cat) 25%,#fff)}.category-card .cat-money,.category-title h2,.mini-title{color:var(--cat)}.category-section{border-left:6px solid var(--cat)}.section-total{background:#fff;border:1px solid color-mix(in srgb,var(--cat) 25%,#fff);color:var(--cat);border-radius:999px;padding:7px 12px;font-weight:800}.mini-group{margin:14px;border:1px solid var(--line);border-radius:14px;overflow:hidden}.mini-title{display:flex;justify-content:space-between;padding:10px 12px;font-size:13px;font-weight:700;background:rgba(255,255,255,.55)}table{border-collapse:collapse;width:100%;font-size:13px;background:#fff}th{background:var(--teal2);color:#fff;text-align:left;padding:10px 9px;white-space:nowrap}td{border-top:1px solid var(--line);padding:9px;vertical-align:top}tbody tr:nth-child(even){background:#f8fcfb}.empty-cell{text-align:center;color:#78908b;padding:18px}.signature{display:flex;justify-content:space-between;gap:18px;margin-top:24px}.sig-box{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;flex:1;min-height:110px}.footer{text-align:center;color:#607a75;font-size:12px;margin:24px 0 8px}@media(max-width:900px){.category-grid{grid-template-columns:1fr 1fr}.summary-grid{grid-template-columns:1fr 1fr}}@media(max-width:760px){.wrap{padding:14px}.hero,.signature{flex-direction:column}.hero-badge{text-align:left}.category-grid,.summary-grid{grid-template-columns:1fr}table{font-size:12px;display:block;overflow-x:auto}}@media print{.toolbar{display:none}body{background:#fff}.wrap{max-width:none;padding:0}.hero,.report-section,.summary-card,.sig-box,.category-overview{box-shadow:none}.report-section,.category-card,.notice{break-inside:avoid}table{display:table;overflow:visible}}
  </style>`;
  const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KARLA Employer Payout Report - ${esc(exportMonthLabel(month))}</title>${css}</head><body><div class="wrap"><div class="toolbar"><button class="print-btn" onclick="window.print()">Print / Save PDF</button></div><header class="hero"><div><h1>KARLA Employer Payout Report</h1><p><b>Dr. Vinya Konijeti</b> · KARLA Mind & Neuromodulation · 36 Jubilee Hills</p><p>Month: ${esc(exportMonthLabel(month))} · Generated: ${esc(fmtDate(todayISO()))}</p></div><div class="hero-badge"><span>Total payout claim</span><strong>${esc(money(summary.cut))}</strong><span>Total billed/collected: ${esc(money(summary.billed))}</span></div></header><div class="notice"><b>rTMS rule:</b> Installments are documented for transparency and payout remains ₹0 per installment. Full payout is claimed when the course fee is fully collected; early termination before full collection books a pro-rata payout based on amount collected.</div><div class="summary-grid"><div class="summary-card payout"><div class="label">My payout claim</div><div class="value">${esc(money(summary.cut))}</div></div><div class="summary-card billed"><div class="label">Billed / collected</div><div class="value">${esc(money(summary.billed))}</div></div><div class="summary-card entries"><div class="label">Total entries</div><div class="value">${summary.items.length}</div></div><div class="summary-card rtms"><div class="label">rTMS settlements</div><div class="value">${rtmsSettlements.length}</div></div></div>${categoryCards(byCategory)}${reportTable('Overview',overview,['Metric','Value'])}${reportTable('Payout Summary by Category',byCategory,['Category','Entries','Billed','My Payout'],'Category-wise totals for employer review.')}${groupedPayoutSections(payoutItems)}${rtmsGroupedByCategorySection(rtmsSettleRows,'rTMS Full / Early-Closure Settlements',['Category','Date','Patient ID','Name','Source','Course Fee','My Payout','Sessions','Notes'],'rTMS payout appears here after full settlement or pro-rata early closure.')}${rtmsGroupedByCategorySection(rtmsPayRows,'rTMS Installments / Sessions Documented',['Category','Date','Patient ID','Name','Source','Amount Collected','Sessions Logged','My Payout','Notes'],'Installment payout is always ₹0; this section documents collections and sessions.')}${reportTable('rTMS Installments Summary by Location',rtmsInstallByLocation,['Category','Entries','Billed','My Payout'],'Installment collections grouped by rTMS location/source.')}${reportTable('Active rTMS Outstanding',activeRtms,['Category','Patient ID','Name','Source','Course #','Course Fee','Collected','Remaining','Sessions','Expected Payout on Settlement'],'Outstanding active courses at the time of export.') }<div class="signature"><div class="sig-box"><b>Prepared by</b><br><br>Dr. Vinya Konijeti<br>KARLA Mind & Neuromodulation</div><div class="sig-box"><b>Employer verification / notes</b><br><br></div></div><div class="footer">KARLA Mind & Neuromodulation · Employer payout report generated from KARLA Billing Tracker</div></div></body></html>`;
  download(`karla-employer-payout-${month}-${todayISO()}.html`, html, 'text/html;charset=utf-8');
  document.getElementById('exportReportDialog')?.close();
  toast('Employer HTML report exported');
}
