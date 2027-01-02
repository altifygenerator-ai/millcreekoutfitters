// Local CLI-forwarded webhook seam only. No production or preview HTTP route.
import {createServer} from 'node:http';
const MAX=262144;
export async function startStripeLoopbackReview({adapter,port=0,onResult=()=>{}}={}){
 if(typeof adapter?.reviewWebhook!=='function'||!Number.isInteger(port)||port<0||port>65535)throw Error('review adapter required');
 const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const reply=(status,body)=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}};
  if(req.method!=='POST'||req.url!=='/stripe-review/webhook'){reply(404,{received:false});req.resume();return;}
  const sig=req.headers['stripe-signature'];
  if(typeof sig!=='string'||sig.length>4096||!sig){reply(400,{received:false});req.resume();return;}
  if(Number(req.headers['content-length'])>MAX){reply(413,{received:false});req.resume();return;}
  try{
   const chunks=[];let size=0;
   for await(const chunk of req){
    size+=chunk.length;if(size>MAX){reply(413,{received:false});return;}
    chunks.push(chunk);
   }
   const r=await adapter.reviewWebhook(Buffer.concat(chunks,size),sig);
   // Only a proven durable receipt is acknowledged, not an unbound or failed
   // event. The callback receives only a decision and reason, not raw data.
   const received=r?.receiptPersisted===true;
   const status=received?200:r?.decision==='blocked'?400:503;
   const summary={received,decision:r?.decision??'unknown',reason:r?.reason??null};
   reply(status,summary);
   try {onResult(summary);}catch{}
  }catch{reply(503,{received:false});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {url:'http://127.0.0.1:'+server.address().port+'/stripe-review/webhook',close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
