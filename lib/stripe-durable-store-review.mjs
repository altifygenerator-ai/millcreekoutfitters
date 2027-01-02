/**
 * Persistent SQL attempt/receipt store for the isolated acct_fixture only.
 * No service connection or production route. A trusted snapshot reader must
 * derive evidence in the same transaction under the booking/inventory lock.
 * The caller must not accept snapshots or event observations from an HTTP body.
 */
import {prepareStripeBookingAttempt,planStripeBookingCheckout} from './stripe-booking-plan.mjs';
// Only the known fixture and the verified Mill Creek test account are accepted.
export const MILL_CREEK_TEST_ACCOUNT='acct_1GJp4jJ4SWBLPOzH';
const row=async(t,sql,args=[]) => (await t.query(sql,args)).rows[0]??null;
const select='select * from mco_stripe_review.attempts where id=$1 and account_id=$2 for update';
const restore=r=>({...r.attempt,status:r.status,...(r.session_id?{sessionId:r.session_id}:{})});
const eventTypes=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired']);
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const pref=(x,p)=>typeof x==='string'&&x.startsWith(p)&&/^[A-Za-z0-9_]+$/.test(x)&&x.length>p.length&&x.length<=150;
export function durableFixtureStore({db,loadSnapshot,clock,fixtureOnly,accountId='acct_fixture'}={}){
 if(!['acct_fixture',MILL_CREEK_TEST_ACCOUNT].includes(accountId))return null;
 const context={mode:'sandbox',livemode:false,accountId};
 if(fixtureOnly!==true||typeof db?.transaction!=='function'||typeof loadSnapshot!=='function'||typeof clock!=='function')return null;
 const scoped=x=>x?.accountId===accountId;
 // Same serialization key used by native allocation routines. The persistent
 // unique constraints remain a second line of defense across worker restarts.
 const locked=fn=>db.transaction(async t=>{
  await t.query('select pg_advisory_xact_lock(104729,1024)');
  return fn(t);
 });
 const snapshot=async(t,a,candidate)=>loadSnapshot(t,{bookingId:a.bookingId,attemptId:a.id,candidate});
 const match=(s,a)=>prepareStripeBookingAttempt({context,snapshot:s,purpose:a.purpose,attemptId:a.id,
  createdAt:a.createdAt,expiresAt:a.expiresAt,integrationIdentifier:a.integrationIdentifier,now:a.createdAt}).attempt?.requestHash===a.requestHash;
 const valid=async(t,r,now,candidate)=>{const a=restore(r),s=await snapshot(t,a,candidate);
  if(!match(s,a)||now>=a.expiresAt||!Number.isSafeInteger(now)||now<a.createdAt||
   (a.purpose==='deposit'&&s.booking.hold_until_epoch<=now))return null;
  return {a,s};
 };
 const manual=(t,r,sid=null)=>t.query("update mco_stripe_review.attempts set status='manual_review',session_id=coalesce(session_id,$2) where id=$1",[r.id,sid]);
 return {
  // Preparing an attempt does not extend a hold, create a booking or post funds.
  async prepare(input){
   if(!scoped(input))return null;
   return locked(async t=>{
    const s=await loadSnapshot(t,{bookingId:input.bookingId,attemptId:input.attemptId});
    if(s?.booking?.id!==input.bookingId)return null;
    const now=clock(),p=prepareStripeBookingAttempt({context,snapshot:s,purpose:input.purpose,
      attemptId:input.attemptId,createdAt:now,now,expiresAt:input.expiresAt,integrationIdentifier:input.integrationIdentifier});
    if(p.decision!=='prepare-attempt-review')return null;
    const a=p.attempt;
    const r=await row(t,"insert into mco_stripe_review.attempts(id,booking_id,account_id,request_hash,attempt,status) values($1,$2,$3,$4,$5::jsonb,'prepared') on conflict do nothing returning id",
     [a.id,a.bookingId,accountId,a.requestHash,JSON.stringify(a)]);
    return r?a:null;
   });
  },
  async reserveCreate(input){
   if(!scoped(input))return null;
   return locked(async t=>{
    const r=await row(t,select,[input.attemptId,accountId]);if(r?.status!=='prepared')return null;
    const now=clock(),v=await valid(t,r,now);
    if(!v||planStripeBookingCheckout({context,snapshot:v.s,attempt:v.a,now}).decision!=='sandbox-checkout-review'){
     await manual(t,r);return null;
    }
    await t.query("update mco_stripe_review.attempts set status='creating' where id=$1",[r.id]);
    return {status:'creating',attempt:v.a,snapshot:v.s,requestHash:r.request_hash};
   }); // committed before returning to provider caller
  },
  async bindSession(input){
   if(!scoped(input)||!pref(input.sessionId,'cs_test_')||!hex(input.requestHash))return null;
   return locked(async t=>{
    const r=await row(t,select,[input.attemptId,accountId]);
    if(r?.status!=='creating'||r.request_hash!==input.requestHash)return null;
    if(await row(t,'select id from mco_stripe_review.attempts where session_id=$1',[input.sessionId])){
     await manual(t,r);return null;
    }
    if(!await valid(t,r,clock())){await manual(t,r,input.sessionId);return null;}
    await t.query("update mco_stripe_review.attempts set status='open',session_id=$2 where id=$1",[r.id,input.sessionId]);
    return {status:'open',attemptId:r.id,accountId,sessionId:input.sessionId,requestHash:r.request_hash};
   });
  },
  async loadEventReview(input){
   if(!scoped(input))return null;
   return locked(async t=>{
    const r=await row(t,select,[input.attemptId,accountId]);
    if(!r||!r.session_id||r.session_id!==input.sessionId)return null;
    const a=restore(r),s=await snapshot(t,a);
    if(!s||s.paymentLedgerComplete!==true)return null;
    const e=await row(t,'select * from mco_stripe_review.receipts where account_id=$1 and event_id=$2',[accountId,input.eventId]);
    const seenEvent=e?{id:e.event_id,type:e.event_type,accountId,sessionId:e.session_id}:null;
    // The fixture reader must explicitly prove the actual payment lookup.
    if(s.existingPayment===undefined)return null;
    return {snapshot:s,attempt:a,lookupsComplete:true,seenEvent,existingPayment:s.existingPayment};
   });
  },
  async recordReview(o){
   if(!scoped(o)||!pref(o.eventId,'evt_')||!eventTypes.has(o.type))return null;
   return locked(async t=>{
    const r=await row(t,select,[o.attemptId,accountId]);
    if(!r||r.session_id!==o.sessionId)return null;
    const e=await row(t,'select * from mco_stripe_review.receipts where account_id=$1 and event_id=$2',[accountId,o.eventId]);
    if(e)return e.attempt_id===r.id&&e.session_id===o.sessionId&&e.event_type===o.type&&o.decision==='duplicate-event-no-op'?{eventId:o.eventId,attemptId:r.id,persisted:true}:null;
    let decision=o.decision,reason=o.reason??null,accepted=true;
    if(o.paymentCandidate){
     const c=o.paymentCandidate;
     const prior=await row(t,'select * from mco_stripe_review.candidates where attempt_id=$1 or (account_id=$2 and (intent_id=$3 or charge_id=$4))',
      [r.id,accountId,c.external_id,o.chargeId]);
     const v=await valid(t,r,clock(),c);
     if(decision!=='sandbox-settlement-review'||r.status!=='open'||!v||v.s.existingPayment!==null||
      c.provider!=='stripe'||c.booking_id!==r.booking_id||c.amount_cents!==r.attempt.amount_cents||!pref(c.external_id,'pi_')||!pref(o.chargeId,'ch_')){
      decision='review-only';reason='atomic-recheck-failed';accepted=false;
     }else if(prior){
      decision='review-only';reason='existing-candidate-needs-reconciliation';accepted=false;
     }else{
      await t.query('insert into mco_stripe_review.candidates(attempt_id,account_id,intent_id,charge_id,booking_id,amount_cents) values($1,$2,$3,$4,$5,$6)',
       [r.id,accountId,c.external_id,o.chargeId,r.booking_id,c.amount_cents]);
     }
    }else if(decision==='sandbox-settlement-review'){decision='review-only';reason='candidate-missing';accepted=false;}
    // Receipt and candidate are committed in the same transaction; never ledger writes.
    await t.query('insert into mco_stripe_review.receipts(account_id,event_id,attempt_id,session_id,event_type,decision,reason) values($1,$2,$3,$4,$5,$6,$7)',
     [accountId,o.eventId,r.id,o.sessionId,o.type,decision,reason]);
    return {eventId:o.eventId,attemptId:r.id,persisted:accepted};
   });
  }
 };
}
