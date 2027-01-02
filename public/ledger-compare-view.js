// Values from authenticated, validated ledger snapshots; comparisons never pretend to be profit.
const amount=n=>Number.isSafeInteger(n);
export function ledgerTotals(snapshot){
 if(!snapshot||!Array.isArray(snapshot.rows)||snapshot.rows.length!==4)return null;
 const seen=new Set(),out={grossCents:0,refundCents:0,netCents:0};
 for(const r of snapshot.rows){
  if(!['booking','pos'].includes(r?.scope)||!['cash','stripe'].includes(r?.provider)||seen.has(r.scope+r.provider)||
    !amount(r.grossCents)||r.grossCents<0||!amount(r.refundCents)||r.refundCents<0||!amount(r.netCents)||r.netCents!==r.grossCents-r.refundCents)return null;
  seen.add(r.scope+r.provider);
  for(const k of Object.keys(out)){out[k]+=r[k];if(!amount(out[k]))return null;}
 }
 return out;
}
const quoted=x=>'"'+String(x).replace(/"/g,'""')+'"';
export function ledgerCsv(parts){
 const rows=[['period_start_ct','period_end_ct','as_of','ledger','method','recorded_gross_cents','recorded_refunds_cents','net_recorded_cents','pending_entries','review_entries']];
 for(const d of parts){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d?.start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(d?.end||'')||!Number.isFinite(Date.parse(d.asOf))||!ledgerTotals(d))return null;
  for(const r of d.rows){
   if(!amount(r.pendingCount)||r.pendingCount<0||!amount(r.reviewCount)||r.reviewCount<0)return null;
   rows.push([d.start,d.end,d.asOf,r.scope,r.provider,r.grossCents,r.refundCents,r.netCents,r.pendingCount,r.reviewCount]);
  }
 }
 return rows.map(r=>r.map(quoted).join(',')).join('\r\n')+'\r\n';
}
