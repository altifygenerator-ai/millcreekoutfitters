/**
 * First-deposit, single exact lodging fixture reader. Called ONLY inside the
 * private durable fixture store's transaction/advisory lock. Uses the existing
 * native tables and exact-quote review bindings, not caller-supplied flags.
 * No runtime route, live grants, hold extensions or provider calls.
 */
import {createHash} from 'node:crypto';
const canonical=v=>{
 if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isSafeInteger(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(v&&Object.getPrototypeOf(v)===Object.prototype)return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 throw Error('noncanonical evidence');
};
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const first=async(t,s,p)=>(await t.query(s,p)).rows[0]??null;
const count=async(t,s,p)=>Number((await first(t,s,p)).n);
export function nativeLodgingFixtureReader({fixtureOnly}={}){
 if(fixtureOnly!==true)return null;
 return async(t,{bookingId,attemptId,candidate}={})=>{
  if(!uuid(bookingId)||!uuid(attemptId))return null;
  // Reacquire the same lock: also safe if invoked independently in a fixture.
  await t.query('select pg_advisory_xact_lock(104729,1024)');
  // Read only. The original allocation exclusion constraint protects overlaps.
  const r=await first(t,`select b.id,b.source,b.state,b.subtotal_cents,b.tax_cents,b.deposit_cents,
   floor(extract(epoch from b.hold_until))::bigint hold_epoch, b.created_at,
   a.id allocation_id,a.resource_id,a.starts_at,a.ends_at,a.blocked_until,a.active,a.purpose,a.price_cents,
   q.snapshot,q.quote_hash,q.plan_hash,q.verified_at,q.inventory_verified_at,
   p.source_hash,p.approval_reference,p.version,p.revision,
   res.kind,res.capacity,res.turnaround_minutes,res.billing,res.minimum_units,
   public.mc_duration(res.billing,a.starts_at,a.ends_at) duration_units,n.verified_group,
   public.mc_booking_balance(b.id) balance
   from public.mc_bookings b
   join mco_quote_review.binding binding on binding.booking_id=b.id
   join mco_quote_review.quote q on q.id=binding.quote_id
   join mco_quote_review.plan p on p.plan_hash=q.plan_hash and p.active
   join public.mc_staff owner on owner.user_id=p.approved_by and owner.active and owner.role='owner'
   join public.mc_staff actor on actor.user_id=binding.actor_id and actor.active and actor.role in ('owner','manager')
   join public.mc_allocations a on a.id=binding.allocation_id and a.booking_id=b.id
   join public.mc_resources res on res.id=a.resource_id and res.active
   join mco_quote_review.named_resource n on n.resource_id=res.id
   where b.id=$1 and b.source='phone' and b.state='held' and b.hold_until>clock_timestamp()
    and b.customer_id=q.customer_id and b.request_key=q.id and b.created_by=binding.actor_id
    and b.hold_until=binding.expires_at and b.request_payload->>'quote_hash'=q.quote_hash
    and binding.quote_hash=q.quote_hash and binding.exact_snapshot=q.snapshot and a.rate_snapshot=q.snapshot
    and a.active and a.purpose='reservation' and a.starts_at>b.hold_until and a.price_cents=b.subtotal_cents
    and q.verified_at<=b.created_at and q.verified_at>=b.created_at-interval '10 minutes'
    and q.inventory_verified_at<=b.created_at and q.inventory_verified_at>=b.created_at-interval '15 minutes'
    and (q.snapshot->>'sourceCapturedAt')::timestamptz between b.created_at-interval '6 hours' and b.created_at
    and q.snapshot->>'sourceSnapshotDate'=(b.created_at at time zone 'America/Chicago')::date::text
   for update of b,a for share of binding,q,p,owner,actor,res,n`,[bookingId]);
  if(!r)return null;
  const s=r.snapshot,line=s?.lines?.[0],slot=line?.allocations?.[0],tot=s?.totals;
  const num=x=>x===null?null:Number(x);
  if(!s||hash(s)!==r.quote_hash||s.planHash!==r.plan_hash||s.sourceHash!==r.source_hash||
    s.approvalReference!==r.approval_reference||s.version!==r.version||s.revision!==r.revision||
    s.currency!=='USD'||s.lines.length!==1||line.role!=='primary'||line.quantity!==1||line.durationSpec?.unit!=='night'||
    line.allocations.length!==1||line.requirements?.length!==1||!['cabin','campsite'].includes(r.kind)||
    line.requirements[0].kind!==r.kind||slot.resourceId!==r.resource_id||slot.group!==r.verified_group||
    slot.capacity!==r.capacity||slot.turnaroundMinutes!==r.turnaround_minutes||slot.guests!==line.participants||
    r.billing!=='night'||num(r.duration_units)!==line.durationSpec.count||num(r.duration_units)<r.minimum_units||
    !Number.isInteger(slot.guests)||slot.guests<1||slot.guests>r.capacity||
    new Date(slot.startAt).getTime()!==new Date(r.starts_at).getTime()||
    new Date(slot.endAt).getTime()!==new Date(r.ends_at).getTime()||
    new Date(slot.blockedUntil).getTime()!==new Date(r.blocked_until).getTime()||
    new Date(r.blocked_until).getTime()!==new Date(r.ends_at).getTime()+r.turnaround_minutes*60000||
    tot.securityDepositCents!==0||tot.priceCents!==num(r.subtotal_cents)||tot.taxCents!==num(r.tax_cents)||
    tot.bookingDepositCents!==num(r.deposit_cents)||tot.totalCents!==tot.priceCents+tot.taxCents||
    line.priceCents!==tot.priceCents||line.taxCents!==tot.taxCents||line.bookingDepositCents!==tot.bookingDepositCents)return null;
  const [allocs,imports,payments,sales,otherAttempts]=await Promise.all([
   count(t,'select count(*) n from public.mc_allocations where booking_id=$1',[bookingId]),
   count(t,"select count(*) n from public.mc_import_records where entity_kind='booking' and local_id=$1",[bookingId]),
   count(t,'select count(*) n from public.mc_payments where booking_id=$1',[bookingId]),
   count(t,'select count(*) n from public.mc_sales where booking_id=$1',[bookingId]),
   count(t,'select count(*) n from mco_stripe_review.attempts where booking_id=$1 and id<>$2',[bookingId,attemptId])
  ]);
  // This deliberately supports first deposit only. Never infer zero from a
  // partial ledger, or treat a local existing payment as permission to retry.
  if(allocs!==1||imports!==0||payments!==0||sales!==0||otherAttempts!==0)return null;
  if(candidate&&await count(t,"select count(*) n from public.mc_payments where provider='stripe' and external_id=$1",[candidate.external_id])!==0)return null;
  if(r.balance?.store_cents!==0||r.balance?.paid_cents!==0||r.balance?.refunded_cents!==0||
     r.balance?.net_paid_cents!==0||r.balance?.total_cents!==tot.totalCents||r.balance?.balance_cents!==tot.totalCents)return null;
  return {complete:true,nativeOwnershipVerified:true,importMatches:imports,paymentLedgerComplete:true,
   attemptLedgerComplete:true,otherActiveAttempts:otherAttempts,unresolvedPayments:0,
   inventoryReconciled:true,paymentTermsApproved:true,activeReservationAllocations:true,
   allocationHash:hash([r.allocation_id,r.resource_id,slot,r.verified_group]),termsHash:r.quote_hash,
   booking:{id:r.id,source:r.source,state:r.state,subtotal_cents:num(r.subtotal_cents),tax_cents:num(r.tax_cents),
    deposit_cents:num(r.deposit_cents),hold_until_epoch:num(r.hold_epoch)},balance:r.balance,existingPayment:null};
 };
}
