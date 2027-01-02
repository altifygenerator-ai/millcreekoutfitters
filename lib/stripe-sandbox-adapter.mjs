/**
 * Server-only Stripe sandbox transport. No public route or production activation.
 * The caller MUST supply a private, transactional attempt store. The isolated fixture store
 * implements this contract; no production store is wired. The adapter never posts money or confirms bookings.
 */
import Stripe from 'stripe';
import {planStripeBookingCheckout,planStripeBookingEvent} from './stripe-booking-plan.mjs';
const VERSION='2026-12-16.endive';
const id=(x,p)=>typeof x==='string'&&x.startsWith(p)&&/^[A-Za-z0-9_]+$/.test(x)&&x.length>p.length&&x.length<=200;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const types=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired']);
const result=(reason,decision='review-only')=>({decision,reason,automaticWrites:false});
const reference=x=>typeof x==='string'?x:x?.id;
const seconds=()=>Math.floor(Date.now()/1000);

export function sandboxSettings(env=process.env){
  if(env.MCO_STRIPE_SANDBOX_REVIEW!=='true'||!['preview','development'].includes(env.VERCEL_ENV)||
    env.MCO_STRIPE_MODE!=='sandbox'||!id(env.MCO_STRIPE_SANDBOX_ACCOUNT,'acct_')||
    typeof env.MCO_STRIPE_SANDBOX_KEY!=='string'||!/^rk_test_[A-Za-z0-9_]{16,}$/.test(env.MCO_STRIPE_SANDBOX_KEY)||
    typeof env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET!=='string'||!/^whsec_[A-Za-z0-9_]{16,}$/.test(env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET))return null;
  let url;
  try{url=new URL(env.MCO_STRIPE_SANDBOX_RETURN_ORIGIN);}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.port||
    !/^millcreekoutfitters-[a-z0-9-]+-hometown-webs-projects\.vercel\.app$/.test(url.hostname))return null;
  return {accountId:env.MCO_STRIPE_SANDBOX_ACCOUNT,key:env.MCO_STRIPE_SANDBOX_KEY,
    secret:env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET,origin:url.origin};
}

/** No HTTP or database side effects upon constructing this server-only adapter. */
export function sandboxAdapter({env=process.env,store,clientFactory=(key,opts)=>new Stripe(key,opts),clock=seconds}={}){
  const cfg=sandboxSettings(env);
  if(!cfg||!store||typeof store.reserveCreate!=='function'||typeof store.bindSession!=='function'||
    typeof store.loadEventReview!=='function'||typeof store.recordReview!=='function')return null;
  const client=clientFactory(cfg.key,{apiVersion:VERSION,maxNetworkRetries:0,timeout:8000});
  const context={mode:'sandbox',livemode:false,accountId:cfg.accountId};
  const accountMatches=async()=>{
    const a=await client.accounts.retrieve();
    return a?.object==='account'&&a.id===cfg.accountId;
  };
  async function createCheckout(attemptId){
    if(!uuid(attemptId))return result('invalid-attempt','blocked');
    try{
      // An atomic store implementation must serialize native ownership and snapshot
      // checks, then transition prepared -> creating before returning a reservation.
      // It MUST return null on any retry, unknown previous result or conflict.
      const now=clock();
      if(!await accountMatches())return result('merchant-account-mismatch','blocked');
      const reserved=await store.reserveCreate({attemptId,accountId:cfg.accountId,now});
      if(!reserved||reserved.status!=='creating'||reserved.attempt?.id!==attemptId||
        reserved.attempt?.status!=='prepared'||reserved.requestHash!==reserved.attempt.requestHash)
        return result('durable-creation-reservation-not-proven');
      const plan=planStripeBookingCheckout({context,snapshot:reserved.snapshot,attempt:reserved.attempt,now:clock()});
      if(plan.decision!=='sandbox-checkout-review')return result('reserved-snapshot-not-eligible');
      // No success-page fulfillment: these fixed review URLs only display a
      // non-authoritative status. The host must later implement those pages.
      const params={...plan.incompleteCandidate,
        success_url:cfg.origin+'/stripe-sandbox-result.html?session_id={CHECKOUT_SESSION_ID}',
        cancel_url:cfg.origin+'/stripe-sandbox-result.html?cancelled=1'};
      const s=await client.checkout.sessions.create(params,{idempotencyKey:plan.idempotencyKey});
      const a=reserved.attempt;
      if(!id(s?.id,'cs_test_')||s.object!=='checkout.session'||s.livemode!==false||
        s.mode!=='payment'||s.status!=='open'||s.client_reference_id!==a.bookingId||
        s.amount_total!==a.amount_cents||s.currency!==a.currency||s.expires_at!==a.expiresAt||
        s.metadata?.mco_attempt_id!==a.id||s.metadata?.mco_booking_id!==a.bookingId||
        s.metadata?.mco_snapshot!==a.requestHash)return result('creation-result-requires-reconciliation');
      let destination;
      try{destination=new URL(s.url);}catch{return result('unsafe-checkout-url');}
      if(destination.protocol!=='https:'||destination.hostname!=='checkout.stripe.com'||destination.username||
        destination.password||destination.port||!destination.pathname.startsWith('/c/pay/'))return result('unsafe-checkout-url');
      // Only release URL after exact durable bind succeeds. Failed/ambiguous
      // calls leave attempt creating for review; never blindly retry POST.
      const bound=await store.bindSession({attemptId,accountId:cfg.accountId,requestHash:a.requestHash,sessionId:s.id});
      if(bound?.status!=='open'||bound.sessionId!==s.id||bound.attemptId!==attemptId||
        bound.accountId!==cfg.accountId||bound.requestHash!==a.requestHash)return result('session-bind-not-confirmed');
      return {decision:'sandbox-session-bound',sessionId:s.id,url:s.url,automaticWrites:false};
    }catch{return result('creation-result-unknown-reconcile-before-retry');}
  }

  async function reviewWebhook(raw,signature){
    // Raw Buffer, never a parsed/re-serialized request body. Bound input size
    // prevents excessive work. The SDK verifies timestamp + HMAC first.
    if(!Buffer.isBuffer(raw)||raw.length<2||raw.length>262144||
      typeof signature!=='string'||signature.length>4096)return result('raw-signature-required','blocked');
    let event;
    try{event=client.webhooks.constructEvent(raw,signature,cfg.secret,300,undefined,clock()*1000);}
    catch{return result('invalid-stripe-signature','blocked');}
    const now=clock();
    if(event?.livemode!==false||!id(event.id,'evt_')||!Number.isSafeInteger(event.created)||
      event.created>now+300||(event.account!=null&&event.account!==cfg.accountId))
      return result('sandbox-event-context-mismatch','blocked');
    if(!types.has(event.type))return result('unsupported-event-requires-separate-reconciliation');
    const s=event.data?.object;
    const attemptId=s?.metadata?.mco_attempt_id;
    if(!uuid(attemptId)||!id(s?.id,'cs_test_')||s.livemode!==false||s.object!=='checkout.session')
      return result('invalid-session-evidence','blocked');
    try{
      if(!await accountMatches())return result('merchant-account-mismatch','blocked');
      // Store must return authoritative snapshot and existing receipt/payment
      // status, exact bound Session, attempt and native provenance. Caller
      // cannot provide a trusted snapshot from a request body.
      const local=await store.loadEventReview({attemptId,sessionId:s.id,eventId:event.id,accountId:cfg.accountId});
      if(!local||local.lookupsComplete!==true||local.attempt?.id!==attemptId||
        local.attempt?.sessionId!==s.id||local.attempt?.accountId!==cfg.accountId)
        return result('unrecognized-or-unbound-session');
      const currentSession=await client.checkout.sessions.retrieve(s.id);
      let currentIntent=null,currentCharge=null;
      if(currentSession?.id===s.id&&currentSession.livemode===false&&
        ['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&
        currentSession.payment_status==='paid'){
        const pi=reference(currentSession.payment_intent);
        if(id(pi,'pi_')){
          currentIntent=await client.paymentIntents.retrieve(pi);
          const charge=reference(currentIntent?.latest_charge);
          if(currentIntent?.id===pi&&currentIntent.livemode===false&&id(charge,'ch_'))
            currentCharge=await client.charges.retrieve(charge);
        }
      }
      const plan=planStripeBookingEvent({context,snapshot:local.snapshot,attempt:local.attempt,
        now:clock(),event,verified:{rawSignature:true,accountId:cfg.accountId},
        currentSession,currentIntent,currentCharge,seenEvent:local.seenEvent,
        existingPayment:local.existingPayment,lookupsComplete:true});
      // The store must atomically persist redacted evidence/receipt and review
      // candidate. This is NOT authority to post payment or alter inventory.
      const observation={eventId:event.id,type:event.type,accountId:cfg.accountId,attemptId,
        sessionId:s.id,decision:plan.decision,reason:plan.reason??null,paymentCandidate:plan.paymentCandidate??null,chargeId:plan.paymentCandidate?currentCharge?.id:null};
      const saved=await store.recordReview(observation);
      if(saved?.eventId!==event.id||saved.attemptId!==attemptId||saved.persisted!==true)
        return result('receipt-not-confirmed-retry-required');
      return {...plan,receiptPersisted:true,automaticWrites:false};
    }catch{return result('provider-or-receipt-unavailable-retry-required');}
  }
  return {createCheckout,reviewWebhook};
}
