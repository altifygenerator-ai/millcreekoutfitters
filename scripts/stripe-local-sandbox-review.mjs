// Explicit operator-only command. It cannot target production or a remote DB.
// The Stripe CLI forwards real sandbox events to our loopback receiver.
import {sandboxAdapter,sandboxSettings} from '../lib/stripe-sandbox-adapter.mjs';
import {MILL_CREEK_TEST_ACCOUNT} from '../lib/stripe-durable-store-review.mjs';
import {createLocalStripeFixture} from '../lib/stripe-local-fixture-review.mjs';
import {startStripeLoopbackReview} from '../lib/stripe-loopback-review.mjs';
import Stripe from 'stripe';

async function main(){
 const env=process.env;
 if(process.argv.length!==3||process.argv[2]!=='--run-fictional-sandbox'||env.VERCEL_ENV!=='development'||
    env.MCO_STRIPE_SANDBOX_ACCOUNT!==MILL_CREEK_TEST_ACCOUNT||!sandboxSettings(env)||
    env.CI==='true')throw Error('explicit local sandbox review required');
 const cfg=sandboxSettings(env);
 // Read-only preflight BEFORE seed/create. No key or response printed.
 const client=new Stripe(cfg.key,{apiVersion:'2026-12-16.endive',maxNetworkRetries:0,timeout:8000});
 const account=await client.accounts.retrieve();
 if(account?.id!==MILL_CREEK_TEST_ACCOUNT||account.object!=='account')throw Error('wrong account');
 const fixture=await createLocalStripeFixture({accountId:MILL_CREEK_TEST_ACCOUNT,fixtureOnly:true});
 let server;
 try{
  const adapter=sandboxAdapter({env,store:fixture.store,clock:fixture.clock,clientFactory:()=>client});
  server=await startStripeLoopbackReview({adapter,port:4242,onResult:async summary=>{
   try{console.log(JSON.stringify({webhook:summary,evidence:await fixture.evidence()}));}catch{}
  }});
  console.log('Listening only at '+server.url);
  console.log('Local synthetic review DB retained at '+fixture.dir+'; no production DB connected.');
  const result=await adapter.createCheckout(fixture.attempt.id);
  if(result.decision!=='sandbox-session-bound')throw Error('Checkout not bound; reconcile before any retry');
  console.log('Fictional $30.10 sandbox checkout; use Stripe test payment details only.');
  console.log(result.url);
  console.log('Before test: '+JSON.stringify(await fixture.evidence()));
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
  console.log('Final evidence: '+JSON.stringify(await fixture.evidence()));
 }finally{if(server)await server.close();await fixture.close();}
}
main().catch(()=>{console.error('Local sandbox review stopped. Do not retry creation until prior test attempt is reconciled.');process.exitCode=1;});
