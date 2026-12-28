// Offline, read-only review. Nothing returned by this module can be used to
// insert a booking, allocation, payment, or publicly bookable resource.
const PROVIDER = 'peek';
const TZ = 'America/Chicago';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

const map = [
 ...Array.from({length:14},(_,i)=>({mapId:String(i+1),unitKey:'rv-'+(i+1),label:'RV '+(i+1),
   category:i<5?'Water/electric RV':'Full hookup RV',kind:'campsite',group:i<5?'water':'full'})),
 ...'ABCDEF'.split('').map((letter,i)=>({mapId:letter,unitKey:'cabin-'+letter.toLowerCase(),label:'Cabin '+letter,
   category:i<2?'Bunk':i<4?'Rustic':'Deluxe',kind:'cabin',group:i<2?'bunk':i<4?'rustic':'deluxe'})),
];
const expectedMap=new Map(map.map(r=>[r.mapId,r]));
const sourceGroups=new Map([
 ['Water & Electric Site',{group:'water',products:['Water & Electric RV/Tent Sites']}],
 ['Full Hookup Site',{group:'full',products:['Full Hookup RV Sites']}],
 ['Bunk Cabin',{group:'bunk',products:['Bunk Cabins']}],
 ['Rustic Cabin',{group:'rustic',products:['Rustic Cabins']}],
 ['Deluxe Cabin - Single Queen',{group:'deluxe-single',products:['Deluxe Cabin - Single Queen']}],
 ['Deluxe Cabin - Double Queen',{group:'deluxe-double',products:['Deluxe Cabin - Double Queen']}],
 ['Kawasaki KRX 1000 - 2 Seater',{group:'utv-two'}],
 ['Kawasaki KRX4 1000 - 4 Seater',{group:'utv-four'}]
]);
const tours=new Set([
 '3 Hour - Blue Loop Tour','3 Hour - Frog Bayou Falls Tour',
 '5 Hour - 60 Foot Falls & Mountain Fork Creek Falls Tour',
 '6-7 Hour - Loop to Oark General Store','10-12 hour - Bigfoot Tracks and Ozark Heritage Tour',
 'Kawasaki KRX 1000 - 2 Seater','Kawasaki KRX4 1000 - 4 Seater'
]);
const field=(v,max=240)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():null;
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)?v:null;

function dateValid(v) {
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
 const d=new Date(v+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function localTime(v) {
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)||!dateValid(v.slice(0,10))) return null;
 const [h,m,s]=v.slice(11).split(':').map(Number);
 return h<24&&m<60&&s<60?v:null;
}
function localNow(now) {
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',
   hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const x=Object.fromEntries(fmt.formatToParts(now).map(p=>[p.type,p.value]));
 return x.year+'-'+x.month+'-'+x.day+' '+x.hour+':'+x.minute+':'+x.second;
}
function cents(v) {
 if(typeof v!=='string'||!/^\d{1,7}(?:\.\d{1,2})?$/.test(v.trim())) return null;
 const [whole,part='']=v.trim().split('.');
 return Number(whole)*100+Number(part.padEnd(2,'0'));
}
function duplicateCount(values) {
 const seen=new Set(), duplicates=new Set();
 for(const v of values) {
  if(!v)continue;
  if(seen.has(v)) duplicates.add(v); else seen.add(v);
 }
 return duplicates.size;
}

const shapes={
 resources:{entity:'resource',subtype:null,file:'map-units.csv'},
 bookings:{entity:'booking',subtype:'order_reconciliation_snapshot',file:'future-orders.csv'},
 history:{entity:'booking',subtype:'historical_booking_export',file:'customer-orders.csv'},
 rates:{entity:'rate',subtype:null,file:'live-price-matrix.csv'}
};
function collection(rows,name,manifest,now,cutoff) {
 const shape=shapes[name];
 if(Array.isArray(rows)&&rows.length>100000)throw new RangeError('Snapshot too large for offline review');
 const list=Array.isArray(rows)?rows:[];
 const dates=[...new Set(list.map(r=>r?.payload?.snapshot_date))];
 const snapshot=dates.length===1&&dateValid(dates[0])?dates[0]:null;
 const wrongShape=list.filter(r=>r?.provider!==PROVIDER||r?.entity_kind!==shape.entity||
  r?.state!=='staged'||!field(r?.external_id,240)||
  (r?.payload?.record_subtype??null)!==shape.subtype||r?.payload?.source_file!==shape.file||
  !r?.payload?.raw||typeof r.payload.raw!=='object'||Array.isArray(r.payload.raw)).length;
 const duplicateExternalIds=duplicateCount(list.map(r=>r?.external_id));
 // Manifest is independent source-export metadata, not the ingest received_at.
 // Date labels alone cannot establish that a complete export is current.
 const declared=manifest?.[name];
 const complete=declared?.complete===true&&Number.isSafeInteger(declared?.expectedRows)&&
   declared.expectedRows===list.length&&declared.expectedRows>=0;
 const capturedAt=declared?.capturedAt;
 const captured=typeof capturedAt==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(capturedAt)
    &&dateValid(capturedAt.slice(0,10))?new Date(capturedAt):null;
 const timestampValid=captured&&Number.isFinite(+captured)&&+captured<=+now&&
   +now-+captured<=MAX_AGE_MS&&localNow(captured).slice(0,10)===declared?.snapshotDate;
 const sourceDate=snapshot||(list.length===0&&dateValid(declared?.snapshotDate)?declared.snapshotDate:null);
 const freshness=sourceDate&&sourceDate===declared?.snapshotDate&&sourceDate<=cutoff.slice(0,10)&&timestampValid&&complete?'current':
   sourceDate&&sourceDate<cutoff.slice(0,10)?'stale':'unverified';
 const shapeUsable=Array.isArray(rows)&&wrongShape===0&&duplicateExternalIds===0&&
    (snapshot!==null||(list.length===0&&freshness==='current'));
 return {list,report:{rows:list.length,snapshotDate:sourceDate,shapeUsable,wrongShape,duplicateExternalIds,
   sourceManifestComplete:complete,freshness}};
}
function parseBooking(row) {
 const raw=row?.payload?.raw||{};
 const bid=ref(raw.booking_id), oid=ref(raw.order_id), product=field(raw.product);
 const s=localTime(raw.start_local), e=localTime(raw.end_local);
 const line=field(raw.peek_resource_lines)?.match(/^([1-9]\d{0,2})x (.+)$/);
 const spec=sourceGroups.get(line?.[2]||'');
 const group=spec?.group||null,qty=spec?Number(line[1]):null;
 const allowedProduct=spec?.products?spec.products.includes(product):
   spec&&tours.has(product)&&(!product?.startsWith('Kawasaki')||product===line?.[2]);
 const valid=Boolean(bid&&oid&&s&&e&&s<e&&group&&qty&&allowedProduct);
 return {bid,oid,s,e,group,qty,valid,balance:cents(raw.order_balance_due_usd),total:cents(raw.order_total_usd)};
}
function peak(bookings,groups,cutoff) {
 const events=[];
 for(const b of bookings) {
  if(!groups.includes(b.group)||b.e<=cutoff)continue;
  events.push([b.s<cutoff?cutoff:b.s,b.qty],[b.e,-b.qty]);
 }
 events.sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);
 let running=0, maximum=0;
 for(const [,delta] of events){running+=delta;maximum=Math.max(maximum,running);}
 return maximum;
}

/**
 * Returns only aggregate counts and inactive, incomplete map identity drafts.
 * Never a normalized row serializer. Inputs can contain historical customer
 * data; arbitrary source values (IDs, notes, names, raw fields) stay private.
 * manifest must describe a complete, independently captured source-export set.
 */
export function makePeekMigrationPreflight(input,now=new Date()) {
 if(!(now instanceof Date)||!Number.isFinite(+now))throw new TypeError('Invalid review clock');
 const cutoff=localNow(now),source=input?.sourceManifest||{};
 const collections={
   resources:collection(input?.resourceRows,'resources',source,now,cutoff),
   bookings:collection(input?.bookingRows,'bookings',source,now,cutoff),
   history:collection(input?.historicalRows,'history',source,now,cutoff),
   rates:collection(input?.rateRows,'rates',source,now,cutoff)
 };
 const seen=new Set();let badMapRows=0;
 for(const r of collections.resources.list) {
  const raw=r?.payload?.raw, expected=expectedMap.get(raw?.map_id);
  if(!expected||expected.category!==raw?.type||seen.has(raw.map_id)){badMapRows++;continue;}
  seen.add(raw.map_id);
 }
 const completeMap=collections.resources.report.shapeUsable&&badMapRows===0&&seen.size===map.length;
 const resourceDrafts=completeMap?map.map(x=>({unitKey:x.unitKey,label:x.label,kind:x.kind,category:x.category,
   active:false,rateCents:null,billing:'night',capacity:null,minimumUnits:null,turnaroundMinutes:null,
   bedSubtype:x.group==='deluxe'?null:undefined,
   missing:['approved duration/option price','capacity','minimum stay','turnaround',
     ...(x.group==='deluxe'?['confirm single or double queen layout']:[]),'operational approval']
 })):[];

 const history=new Map();let badHistoryIds=0;
 for(const row of collections.history.list) {
  const r=row?.payload?.raw||{},id=ref(r['Booking ID']);
  if(!id){badHistoryIds++;continue;}
  const items=history.get(id)||[];
  items.push({status:field(r.Status,80),payment:field(r['Payment Status'],80)});
  history.set(id,items);
 }
 const bookings=collections.bookings.list.map(parseBooking);
 const invalidBookings=bookings.filter(b=>!b.valid).length;
 const duplicateBookingRefs=duplicateCount(bookings.map(b=>b.bid));
 // Duplicate order IDs may be legitimate group-product lines. They block
 // aggregate money, never exclude any occupancy from provisional demand.
 const orderDup=duplicateCount(bookings.map(b=>b.oid));
 const demandUsable=collections.bookings.report.shapeUsable&&invalidBookings===0&&duplicateBookingRefs===0;
 const future=bookings.filter(b=>b.e&&b.e>cutoff);
 const match={exact:0,missing:0,ambiguous:0,blankStatus:0,cancelledOrPending:0,
   otherHistoricalStatus:0,paidLabel:0,balanceDueLabel:0,otherPaymentLabel:0,paymentLabelConflicts:0};
 let moneyUnverifiable=0,zeroBalance=0,positiveBalance=0,balanceSum=0;
 for(const b of future){
   const matches=history.get(b.bid)||[];
   if(matches.length===1){
     match.exact++;
     const {status,payment}=matches[0];
     if(!status)match.blankStatus++;
     else if(/cancel|pending|refund/i.test(status))match.cancelledOrPending++;
     else match.otherHistoricalStatus++;
     if(payment==='Paid')match.paidLabel++;
     else if(payment==='Balance Due')match.balanceDueLabel++;
     else match.otherPaymentLabel++;
     if((payment==='Paid'&&b.balance!==null&&b.balance>0)||(payment==='Balance Due'&&b.balance===0))match.paymentLabelConflicts++;
   }else if(matches.length===0)match.missing++;
   else match.ambiguous++;
   if(b.balance===null||b.total===null||b.balance>b.total)moneyUnverifiable++;
   else{balanceSum+=b.balance;if(b.balance===0)zeroBalance++;else positiveBalance++;}
 }
 const moneyUsable=demandUsable&&orderDup===0&&moneyUnverifiable===0;
 const poolDefs=[
  ['water',['water'],5],['full',['full'],9],['bunk',['bunk'],2],['rustic',['rustic'],2],
  ['deluxe',['deluxe-single','deluxe-double'],2],['deluxe-single',['deluxe-single'],null],
  ['deluxe-double',['deluxe-double'],null],['utv-two',['utv-two'],null],['utv-four',['utv-four'],null]
 ];
 const pools=poolDefs.map(([group,categories,possible])=>{
   const demand=demandUsable?peak(bookings,categories,cutoff):null;
   const capacity=completeMap?possible:null;
   return {group,mapCount:capacity,provisionalPeak:demand,overMapCount:demand!==null&&capacity!==null?demand>capacity:null};
 });

 const rateKeys=new Map();let invalidRateRows=0,numericDeposits=0;
 for(const row of collections.rates.list){
  const raw=row?.payload?.raw||{};
  const product=field(raw.product),duration=field(raw.duration),option=field(raw.option);
  const price=cents(raw.price_usd),deposit=cents(raw.deposit_usd_as_displayed);
  if(deposit!==null)numericDeposits++;
  if(!product||!duration||!option||price===null){invalidRateRows++;continue;}
  const key=JSON.stringify([product,duration,option].map(s=>s.toLowerCase()));
  rateKeys.set(key,(rateKeys.get(key)||0)+1);
 }
 const duplicateRateKeys=[...rateKeys.values()].filter(n=>n>1).length;
 const sourceReports=Object.fromEntries(Object.entries(collections).map(([k,v])=>[k,v.report]));
 const sourcesCurrent=Object.values(sourceReports).every(report=>report.freshness==='current'&&report.shapeUsable);
 const blockers=[
  ...(!sourcesCurrent?['Complete current source-export manifests and exact snapshots required']:[]),
  ...(!completeMap?['Map identities do not reconcile exactly']:[]),
  ...(!demandUsable?['Unclassified, incomplete, or duplicate booking records']:[]),
  ...(match.missing||match.ambiguous||badHistoryIds?['Missing or ambiguous historical references']:[]),
  ...(match.blankStatus||match.cancelledOrPending?['Unverified current booking/cancellation status']:[]),
  ...(!moneyUsable?['Order balance totals cannot be safely aggregated']:[]),
  ...(match.paymentLabelConflicts?['Historical payment labels disagree with order balance snapshots']:[]),
  ...(pools.some(p=>p.overMapCount===true)?['Provisional pooled demand exceeds map count']:[]),
  ...(invalidRateRows||duplicateRateKeys?['Malformed or duplicate option pricing']:[]),
  ...(numericDeposits!==collections.rates.list.length?['Unverified deposit amounts']:[]),
  'No source row establishes the current named site or vehicle assignment',
  'Confirm deluxe bed mapping, fleet identities, guides, exact occupancy/turnaround and named-site promises',
  'Confirm approved duration/option rates, restrictions, tax, deposits and terms',
  'Protect Peek-owned financial obligations; balance snapshots are not payment transactions',
  'Owner-approved import, concurrency and provider verification required'
 ];
 return {
   mode:'review-only',migrationAllowed:false,publicAvailabilityAllowed:false,paymentCreationAllowed:false,
   asOf:now.toISOString(),cutoffLocal:cutoff,sourceReports,sourcesCurrent,
   inventory:{expected:map.length,matched:seen.size,invalid:badMapRows,completeMap,resourceDrafts},
   bookings:{rows:bookings.length,invalid:invalidBookings,duplicateBookingRefs,
     duplicateOrderRefs:orderDup,futureCandidateRows:demandUsable?future.length:null,
     namedAllocationDrafts:[],historicalMatches:match,pools,
     demandBasis:'Local-wall-clock source intervals only; every captured future line retained, even when cancelled or pending historically. Verify current status, timezone/turnaround, source completeness and exact assignments independently.'},
   balances:{unverifiableRows:moneyUnverifiable,zeroBalanceSnapshotRows:moneyUsable?zeroBalance:null,
     positiveBalanceSnapshotRows:moneyUsable?positiveBalance:null,totalOpenSnapshotCents:moneyUsable?balanceSum:null,
     paymentDrafts:[],basis:'Order balance snapshots only; no receipts or refunds inferred.'},
   rates:{rows:collections.rates.list.length,invalidRows:invalidRateRows,duplicateRateKeys,
     numericDeposits,unknownDeposits:collections.rates.list.length-numericDeposits,approvedPlanDrafts:[]},
   blockers
 };
}
