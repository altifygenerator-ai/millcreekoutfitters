import { units } from '../public/catalog.js';
import { serviceHeaders } from './supabase.js';
import { makePeekMigrationPreflight } from './peek-migration-preflight.js';

// This is an operator review of imported snapshots, never a booking or availability engine.
const MAP_TYPES = {
  'Water & electric': 'Water/electric RV', 'Full hookup': 'Full hookup RV',
  Bunk: 'Bunk', Rustic: 'Rustic', Deluxe: 'Deluxe',
};
const GROUPS = [
  'Water & electric', 'Full hookup', 'Bunk', 'Rustic', 'Deluxe',
  '2-seat UTV', '4-seat UTV', 'Unclassified'
];
const RESOURCE_GROUP = new Map([
  ['Water & Electric Site', 'Water & electric'],
  ['Full Hookup Site', 'Full hookup'],
  ['Bunk Cabin', 'Bunk'],
  ['Rustic Cabin', 'Rustic'],
  ['Deluxe Cabin - Double Queen', 'Deluxe'],
  ['Deluxe Cabin - Single Queen', 'Deluxe'],
  ['Kawasaki KRX 1000 - 2 Seater', '2-seat UTV'],
  ['Kawasaki KRX4 1000 - 4 Seater', '4-seat UTV'],
]);
const PRODUCT_GROUP = new Map([
  ['Water & Electric RV/Tent Sites', 'Water & electric'],
  ['Full Hookup RV Sites', 'Full hookup'],
  ['Bunk Cabins', 'Bunk'],
  ['Rustic Cabins', 'Rustic'],
  ['Deluxe Cabin - Double Queen', 'Deluxe'],
  ['Deluxe Cabin - Single Queen', 'Deluxe'],
]);
const MAX_ROWS = 1000;
const clean = (value, max = 240) => typeof value === 'string' && value.trim().length > 0 &&
  value.trim().length <= max ? value.trim() : null;
const reference = value => typeof value === 'string' && /^[a-z0-9_-]{1,64}$/i.test(value) ? value : null;

function dateValid(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
function localTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ||
      !dateValid(value.slice(0,10))) return null;
  const [hour, minute, second] = value.slice(11).split(':').map(Number);
  return hour <= 23 && minute <= 59 && second <= 59 ? value : null;
}
function nowLocal(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
  }).formatToParts(now);
  const v = name => parts.find(p => p.type === name)?.value;
  return v('year')+'-'+v('month')+'-'+v('day')+' '+v('hour')+':'+v('minute')+':'+v('second');
}
function usdCents(value) {
  if (typeof value !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
}
function getBatch(rows) {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw new Error('invalid snapshot');
  const dates = [...new Set(rows.map(row => row?.payload?.snapshot_date))];
  // Mixed dates may be a partial refresh. Do not combine or silently choose one batch.
  const trustedBatch = dates.length === 1 && dateValid(dates[0]);
  return { snapshotDate: trustedBatch ? dates[0] : null, batchIssue: rows.length === 0 ? 'No snapshot records' :
    trustedBatch ? null : 'Mixed or missing snapshot dates; reconcile sources before using these records' };
}
function mappedInventory(rows) {
  const expected = new Map(units.map(unit => [unit.kind === 'rv' ? unit.key.slice(3) :
    unit.key.at(-1).toUpperCase(), unit.type]));
  const seen = new Set(), counts = new Map();
  let invalid = 0;
  for (const row of rows) {
    const raw = row?.payload?.raw;
    const type = expected.get(raw?.map_id);
    if (!type || MAP_TYPES[type] !== raw?.type || seen.has(raw.map_id)) { invalid++; continue; }
    seen.add(raw.map_id);
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return { expected: expected.size, matched: seen.size, invalid, counts,
    complete: invalid === 0 && seen.size === expected.size };
}
function parseBooking(row) {
  const r = row?.payload?.raw || {};
  const product = clean(r.product), bookingRef = reference(r.booking_id);
  const start = localTime(r.start_local), end = localTime(r.end_local);
  const resourceLine = clean(r.peek_resource_lines);
  const line = resourceLine?.match(/^([1-9]\d{0,2})x (.+)$/);
  const group = RESOURCE_GROUP.get(line?.[2]) || 'Unclassified';
  const qty = line && group !== 'Unclassified' ? Number(line[1]) : null;
  const issues = [];
  if (!bookingRef) issues.push('Booking reference missing or invalid');
  if (!start || !end || start >= end) issues.push('Date range invalid');
  if (!product || !qty) issues.push('Resource line requires manual review');
  if (PRODUCT_GROUP.has(product) && PRODUCT_GROUP.get(product) !== group) issues.push('Product/resource mismatch');
  if (!PRODUCT_GROUP.has(product) && !['2-seat UTV', '4-seat UTV'].includes(group)) issues.push('Product category unverified');
  // Double/single queen must be kept distinct for the eventual inventory assignment.
  if (group === 'Deluxe' && product !== line?.[2]) issues.push('Deluxe subtype mismatch');
  return { bookingRef, product, start, end, group, qty, issues,
    assignment: group === 'Deluxe' ? 'Confirm E/F bed layout and assignment' :
      ['2-seat UTV','4-seat UTV'].includes(group) ? 'Confirm vehicle, guide and fleet' : 'Confirm exact site assignment' };
}
function peakDemand(bookings, group, cutoff) {
  const events = bookings.filter(b => b.group === group && b.issues.length === 0 &&
    b.end > cutoff).flatMap(b => [[b.start < cutoff ? cutoff : b.start, b.qty], [b.end, -b.qty]]);
  // A checkout at the same instant as a check-in does not overlap.
  events.sort((a,b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
  let peak = 0, current = 0;
  for (const [,change] of events) { current += change; peak = Math.max(peak,current); }
  return peak;
}
function parseRate(row) {
  const r = row?.payload?.raw || {};
  return { product: clean(r.product), duration: clean(r.duration), option: clean(r.option),
    priceCents: usdCents(r.price_usd), depositCents: usdCents(r.deposit_usd_as_displayed),
    depositSource: clean(r.deposit_usd_as_displayed, 80) };
}
export function makeMigrationReview({ bookingRows, resourceRows, rateRows }, now = new Date()) {
  const batches = { bookings: getBatch(bookingRows), resources: getBatch(resourceRows), rates: getBatch(rateRows) };
  const inventory = mappedInventory(resourceRows);
  const bookings = bookingRows.map(parseBooking);
  const refs = new Map();
  for (const b of bookings) if (b.bookingRef) refs.set(b.bookingRef, (refs.get(b.bookingRef) || 0) + 1);
  for (const b of bookings) if (refs.get(b.bookingRef) > 1) b.issues.push('Duplicate booking reference');
  bookings.sort((a,b) => (a.start || '').localeCompare(b.start || '') || (a.bookingRef || '').localeCompare(b.bookingRef || ''));
  const rates = rateRows.map(parseRate);
  const rateKeys = new Map();
  for (const r of rates) {
    const key = [r.product,r.duration,r.option].map(v => (v || '').toLowerCase()).join('\u0001');
    rateKeys.set(key,(rateKeys.get(key)||0)+1);
    r.key = key;
  }
  for (const r of rates) {
    r.issues = [
      ...(!r.product || !r.duration || !r.option || r.priceCents === null ? ['Incomplete price row'] : []),
      ...(r.depositCents === null ? ['Deposit not confirmed'] : []),
      ...(rateKeys.get(r.key) > 1 ? ['Duplicate rate key; check source'] : []),
    ];
    delete r.key;
  }
  rates.sort((a,b)=>(a.product || '').localeCompare(b.product || '') || (a.duration || '').localeCompare(b.duration || '',undefined,{numeric:true}) || (a.option || '').localeCompare(b.option || ''));
  const cutoff = nowLocal(now);
  const demandUsable = !batches.bookings.batchIssue && bookings.every(b => b.issues.length === 0);
  const mapUsable = inventory.complete && !batches.resources.batchIssue;
  const pools = GROUPS.map(group => {
    const future = bookings.filter(b => b.group === group && (b.end === null || b.end > cutoff));
    const valid = future.filter(b => !b.issues.length);
    const capacity = mapUsable ? inventory.counts.get(group) ?? null : null;
    const peak = demandUsable && valid.length === future.length ? peakDemand(bookings,group,cutoff) : null;
    return { group, mapUnits: capacity, snapshotReservations: future.length, peakDemand: peak,
      review: peak !== null && capacity !== null && peak > capacity ? 'Snapshot demand exceeds map count' :
        peak === null ? 'Demand cannot be calculated' :
        capacity === null ? 'Fleet or mapping not verified' :
        group === 'Deluxe' ? 'Bed layouts and exact assignments unverified' : 'Exact assignments unverified' };
  });
  return { asOf: now.toISOString(), cutoff, batches, inventory: {expected:inventory.expected,matched:inventory.matched,
    invalid:inventory.invalid,complete:mapUsable}, pools, bookings, rates };
}
async function readRows(cfg, entityKind, subtype) {
  const query = new URLSearchParams({
    select: 'id,provider,entity_kind,external_id,state,payload', provider:'eq.peek', entity_kind:'eq.'+entityKind, limit:String(MAX_ROWS),
    order:'id.asc',
  });
  if (subtype) query.set('payload->>record_subtype','eq.'+subtype);
  const response = await fetch(cfg.url + '/rest/v1/mc_import_records?' + query, {
    headers: { ...serviceHeaders(cfg), Prefer:'count=exact' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('snapshot unavailable');
  const rows = await response.json();
  if (!Array.isArray(rows) || String(rows.length) !== response.headers.get('content-range')?.split('/').pop() ||
      rows.length > MAX_ROWS) throw new Error('incomplete snapshot');
  return rows;
}
// Fetch only the three historical booking fields needed to compare references,
// never raw historical payloads (which contain guest details). Bound query
// lengths and validate exact count for each disjoint filter.
const HISTORY_BATCH=25;
const HISTORY_MAX_REFS=200;
const HISTORY_REF_PATH='payload->raw->>"Booking ID"';
const HISTORY_SELECT=[
  'provider','entity_kind','external_id','state',
  'snapshot_date:payload->>snapshot_date','record_subtype:payload->>record_subtype',
  'source_file:payload->>source_file','booking_ref:'+HISTORY_REF_PATH,
  'status:payload->raw->>Status','payment_status:payload->raw->>"Payment Status"'
].join(',');
async function readHistoricalMatches(cfg,bookingRows){
  const refs=[...new Set(bookingRows.map(r=>reference(r?.payload?.raw?.booking_id)).filter(Boolean))];
  const report={requestedRefs:refs.length,scope:'Filtered historical references only, not a complete historical export'};
  if(refs.length>HISTORY_MAX_REFS)return {rows:[],report:{...report,status:'unavailable',matchedRows:null}};
  if(!refs.length)return {rows:[],report:{...report,status:'no-reference',matchedRows:0}};
  const chunks=[];
  for(let i=0;i<refs.length;i+=HISTORY_BATCH)chunks.push(refs.slice(i,i+HISTORY_BATCH));
  try{
    const lists=await Promise.all(chunks.map(async batch=>{
      const query=new URLSearchParams({
        select:HISTORY_SELECT,provider:'eq.peek',entity_kind:'eq.booking',
        'payload->>record_subtype':'eq.historical_booking_export',order:'id.asc',limit:String(MAX_ROWS)
      });
      // Prior reference validation excludes reserved PostgREST syntax characters.
      query.set(HISTORY_REF_PATH,'in.('+batch.join(',')+')');
      const r=await fetch(cfg.url+'/rest/v1/mc_import_records?'+query,{
        headers:{...serviceHeaders(cfg),Prefer:'count=exact'},signal:AbortSignal.timeout(8000)
      });
      if(!r.ok)throw new Error('historical lookup unavailable');
      const rows=await r.json();
      if(!Array.isArray(rows)||rows.length>MAX_ROWS||
           String(rows.length)!==r.headers.get('content-range')?.split('/').pop())throw new Error('partial historical lookup');
      if(rows.some(row=>row?.provider!=='peek'||row?.entity_kind!=='booking'||row?.state!=='staged'||
           row?.record_subtype!=='historical_booking_export'||row?.source_file!=='customer-orders.csv'||
           !dateValid(row?.snapshot_date)||!clean(row?.external_id)||!batch.includes(row?.booking_ref)))
        throw new Error('unexpected historical projection');
      return rows.map(row=>({provider:row.provider,entity_kind:row.entity_kind,external_id:row.external_id,state:row.state,
        payload:{snapshot_date:row.snapshot_date,record_subtype:row.record_subtype,source_file:row.source_file,
          raw:{'Booking ID':row.booking_ref,Status:row.status,'Payment Status':row.payment_status}}}));
    }));
    const rows=lists.flat();
    if(new Set(rows.map(r=>r.external_id)).size!==rows.length)throw new Error('duplicate source rows');
    return {rows,report:{...report,status:'queried',matchedRows:rows.length}};
  }catch{
    // Do not mistake an unavailable query for absent source history.
    return {rows:[],report:{...report,status:'unavailable',matchedRows:null}};
  }
}
export async function migrationReview(cfg) {
  const [bookingRows,resourceRows,rateRows] = await Promise.all([
    readRows(cfg,'booking','order_reconciliation_snapshot'), readRows(cfg,'resource'), readRows(cfg,'rate')
  ]);
  const now=new Date();
  const review=makeMigrationReview({bookingRows,resourceRows,rateRows},now);
  const lookup=await readHistoricalMatches(cfg,bookingRows);
  const preflight=makePeekMigrationPreflight({bookingRows,resourceRows,rateRows,historicalRows:lookup.rows,
    // Current provider-export metadata has not been independently verified.
    // A live database read or ingestion timestamp is not source freshness.
    sourceManifest:{}},now);
  preflight.historyLookup=lookup.report;
  if(lookup.report.status!=='queried'||(lookup.rows.length>0&&!preflight.sourceReports.history.shapeUsable)){
    preflight.bookings.historicalMatches=null;
    preflight.blockers=preflight.blockers.filter(x=>x!=='Missing or ambiguous historical references');
    preflight.blockers.unshift('Historical reference comparison unavailable or incomplete');
  }
  // Never return raw history records, provider IDs or source manifest guesses.
  // Existing manager-only detail rows remain available as before.
  return {...review,preflight};
}
