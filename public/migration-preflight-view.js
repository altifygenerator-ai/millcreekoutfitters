// Staff-only review presentation. All strings are appended using textContent
// by the caller. Never equate staged records or a zero balance with availability.
const count=v=>Number.isSafeInteger(v)&&v>=0?String(v):'Unverified';
const money=v=>Number.isSafeInteger(v)&&v>=0?
  new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(v/100):'Unverified';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'Unknown date';
const freshness=v=>v==='stale'?'stale':v==='current'?'recent source capture; not approval':'capture unverified';

export function preflightNotes(p){
  if(!p||p.mode!=='review-only'||p.migrationAllowed!==false||p.publicAvailabilityAllowed!==false||p.paymentCreationAllowed!==false)
    return ['Migration preflight unavailable — keep all existing bookings and payments in Peek.'];
  const notes=['Migration preflight — review only. Native migration, availability and payment creation remain disabled.'];
  const reports=p.sourceReports||{};
  const dates=['resources','bookings','rates'].map(k=>k+': '+date(reports[k]?.snapshotDate)+' ('+freshness(reports[k]?.freshness)+')');
  notes.push('Source exports: '+dates.join(' · ')+'. A database read is not a current provider export.');
  const inv=p.inventory||{},b=p.bookings||{},r=p.rates||{},m=p.balances||{};
  notes.push('Map identity candidates: '+count(inv.matched)+' of '+count(inv.expected)+' mapped; '+
    count(Array.isArray(inv.resourceDrafts)?inv.resourceDrafts.length:null)+' incomplete, inactive drafts. '+
    'Future captured lines: '+count(b.futureCandidateRows)+'. None has been assigned to a specific site or vehicle by this review.');
  const pools=Array.isArray(b.pools)?b.pools:[];
  const peak=k=>count(pools.find(x=>x.group===k)?.provisionalPeak);
  notes.push('Provisional peak demand by unresolved subtype: deluxe single queen '+peak('deluxe-single')+
    ', double queen '+peak('deluxe-double')+'; two-seat UTV '+peak('utv-two')+', four-seat UTV '+peak('utv-four')+
    '. Exact E/F layout and vehicle inventory still need confirmation.');
  const h=b.historicalMatches;
  if(h&&p.historyLookup?.status==='queried'){
    notes.push('Historical reference check (captured references only, not full export): '+count(h.exact)+' exact, '+
      count(h.missing)+' missing, '+count(h.ambiguous)+' ambiguous; '+count(h.blankStatus)+' blank historical statuses, '+
      count(h.cancelledOrPending)+' historically cancelled/pending; '+count(h.paymentLabelConflicts)+
      ' payment-label conflicts. Do not remove occupied intervals without a current verified source.');
  }else notes.push('Historical reference check unavailable or incomplete. Do not interpret missing evidence as cancellation or free availability.');
  notes.push('Captured order-balance review (not current amounts to collect): '+count(m.zeroBalanceSnapshotRows)+
    ' zero and '+count(m.positiveBalanceSnapshotRows)+' positive; '+money(m.totalOpenSnapshotCents)+
    ' aggregate. Zero balance is not a verified receipt; Peek retains payment ownership.');
  notes.push('Pricing review: '+count(r.rows)+' option/duration rows, '+count(r.invalidRows)+' invalid, '+
    count(r.duplicateRateKeys)+' duplicate keys, '+count(r.unknownDeposits)+' unknown deposits. No approved rate plan.');
  notes.push('Before cutover: obtain current complete Peek exports and confirm site/fleet assignments, cancellation status, prices, payment terms, and owner approval. Keep Peek running.');
  return notes;
}
