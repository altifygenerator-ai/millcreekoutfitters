import { preflightNotes } from './migration-preflight-view.js';
// Owner/manager review UI. No private data is written to local storage.
const byId = id => document.getElementById(id);
const panel = byId('migration-panel'), loadButton = byId('migration-load'),
  message = byId('migration-message'), content = byId('migration-content'),
  sources = byId('migration-sources'), group = byId('migration-group'),
  period = byId('migration-period'), find = byId('migration-find'),
  rateFind = byId('migration-rate-find'), rateFilter = byId('migration-rate-filter');
const tbody = id => byId(id).tBodies[0];
let token = null, data = null, controller = null, generation = 0;
const dollars = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money = value => Number.isSafeInteger(value) && value >= 0 ? dollars.format(value/100) : 'Unconfirmed';
const dateText = value => value ? value.slice(0,16).replace('T',' ') : 'Unconfirmed';
function row(target, values, isException=false) {
  const tr = target.insertRow();
  if (isException) tr.className = 'exception';
  for (const value of values) tr.insertCell().textContent = value == null ? 'Unknown' : String(value);
}
function note(text) {
  const p = document.createElement('p'); p.textContent = text; sources.append(p);
}
function drawReservations() {
  if (!data) return;
  const target = tbody('migration-res'); target.replaceChildren();
  const q = find.value.trim().toLowerCase();
  const filtered = data.bookings.filter(b =>
    (period.value === 'all' || !b.end || b.end > data.cutoff) &&
    (!group.value || b.group === group.value) &&
    (!q || [b.bookingRef,b.product,b.group].some(v => String(v||'').toLowerCase().includes(q))));
  filtered.forEach(b=>row(target,[b.bookingRef,b.product,dateText(b.start),dateText(b.end),b.qty,
    [...b.issues,b.assignment].join(' · ')], b.issues.length>0));
  byId('migration-res-count').textContent = filtered.length + ' captured reservation records';
}
function drawRates() {
  if (!data) return;
  const target = tbody('migration-rates'); target.replaceChildren();
  const q = rateFind.value.trim().toLowerCase();
  const filtered = data.rates.filter(r => (rateFilter.value !== 'review'||r.issues.length>0) &&
    (!q || [r.product,r.duration,r.option].some(v=>String(v||'').toLowerCase().includes(q))));
  filtered.forEach(r=>row(target,[r.product,r.duration,r.option,money(r.priceCents),
    r.depositCents === null ? r.depositSource || 'Unconfirmed' : money(r.depositCents),
    r.issues.join(' · ') || 'Verify against current configuration'], r.issues.length>0));
  byId('migration-rate-count').textContent = filtered.length + ' captured price rows';
}
function draw() {
  sources.replaceChildren();
  note('Historical snapshot only — refresh the source and resolve assignments, payments and inventory before cutover.');
  for (const [label,batch] of Object.entries(data.batches)) note(label.charAt(0).toUpperCase()+label.slice(1)+
    ': '+(batch.snapshotDate || batch.batchIssue || 'Unknown source date'));
  note(data.inventory.matched+' of '+data.inventory.expected+' map identifiers matched the captured inventory; '+
    (data.inventory.complete?'map baseline complete.':'map baseline needs review.'));
  for (const text of preflightNotes(data.preflight)) note(text);
  const pools = tbody('migration-pools'); pools.replaceChildren();
  group.replaceChildren(new Option('All categories',''));
  for (const p of data.pools) {
    row(pools,[p.group,p.mapUnits,p.snapshotReservations,p.peakDemand,p.review],
      p.peakDemand === null || (p.mapUnits !== null && p.peakDemand > p.mapUnits));
    group.add(new Option(p.group,p.group));
  }
  drawReservations(); drawRates();
}
function clearData() {
  data=null; sources.replaceChildren();
  for(const id of ['migration-pools','migration-res','migration-rates']) tbody(id).replaceChildren();
  group.replaceChildren(new Option('All categories','')); find.value=''; rateFind.value='';
  period.value='upcoming'; rateFilter.value='all';
  byId('migration-res-count').textContent=''; byId('migration-rate-count').textContent='';
  content.hidden=true;
}
export function resetMigrationReview() {
  generation++; controller?.abort(); controller=null; token=null; clearData();
  message.textContent=''; loadButton.disabled=true; loadButton.textContent='Load import review'; panel.open=false;
}
export function setMigrationSession(accessToken) {
  resetMigrationReview(); token=accessToken; loadButton.disabled=!token;
}
loadButton.addEventListener('click',async()=>{
  if(!token||controller)return;
  const epoch=++generation;
  clearData(); controller=new AbortController();
  loadButton.disabled=true; message.textContent='Loading captured records…';
  try{
    const result=await fetch('/api/migration-review',{
      headers:{Authorization:'Bearer '+token},
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]),
    });
    if(!result.ok) throw new Error();
    const response=await result.json();
    if(epoch!==generation)return;
    data=response; draw(); content.hidden=false;
    message.textContent='Review loaded. Not live availability.'; loadButton.textContent='Reload import review';
  } catch {
    if(epoch!==generation)return;
    clearData(); message.textContent='Import review unavailable. Retry or sign in again.';
  } finally{
    if(epoch===generation){controller=null;loadButton.disabled=!token;}
  }
});
for(const node of [group,period,find]) node.addEventListener('input',drawReservations);
for(const node of [rateFind,rateFilter]) node.addEventListener('input',drawRates);
resetMigrationReview();
