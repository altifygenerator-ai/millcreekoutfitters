// Authenticated diagnostic receiver for vQuip. Do not mark coverage/waivers verified from these events.
const supported = new Set([
"precheckin.documents.completed","launch.completed","end-rental.completed",
"manifest.manifest-product.product.assigned","manifest.manifest-product.product.unassigned",
"end-rental.employee-tip.created","end-rental.employee-tip.updated"
]);
const knownKeys = new Set(["event","eventType","event_type","name","type","id","eventId","event_id","timestamp","createdAt","occurredAt","data","payload","detail","reservation","reservationId","reservation_id","booking","bookingId","booking_id","manifest","manifestId","manifest_id","guest","guestId","guest_id","product","productId","product_id","companyId","company_id","status","items","metadata","version","source","test"]);
const cap=262144;
const json=(status:number,obj:unknown)=>new Response(JSON.stringify(obj),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function digest(value:Uint8Array|string):Promise<string>{
 const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(x=>x.toString(16).padStart(2,"0")).join("");
}
function equal(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function obj(x:unknown):Record<string,unknown>|null{return x!==null&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:null;}
function shape(x:Record<string,unknown>){
 const result:Record<string,unknown>={};
 for(const key of Object.keys(x).filter(k=>knownKeys.has(k)).sort()){
  const v=x[key];const child=obj(v);
  result[key]=child?{kind:"object",known_keys:Object.keys(child).filter(k=>knownKeys.has(k)).sort(),field_count:Object.keys(child).length}:Array.isArray(v)?"array":v===null?"null":typeof v;
 }
 return {field_count:Object.keys(x).length,known_fields:result};
}
async function readBody(req:Request):Promise<Uint8Array|null>{
 if(!req.body)return new Uint8Array();
 const r=req.body.getReader(), chunks:Uint8Array[]=[];let size=0;
 try {while(true){const {value,done}=await r.read();if(done)break;if(!value)continue;size+=value.length;if(size>cap){await r.cancel();return null;}chunks.push(value);}}
 finally{r.releaseLock();}
 const out=new Uint8Array(size);let pos=0;for(const chunk of chunks){out.set(chunk,pos);pos+=chunk.length;}return out;
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json(405,{error:"method_not_allowed"});
 const secret=req.headers.get("x-mc-vquip-secret");
 if(!secret||!/^[a-f0-9]{64}$/.test(secret))return json(401,{error:"unauthorized"});
 const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json(503,{error:"receiver_unavailable"});
 const headers={"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"};
 try {
  const config=await fetch(url+"/rest/v1/mc_vquip_webhook_config?singleton=eq.true&select=secret_sha256,enabled",{headers});
  if(!config.ok)return json(503,{error:"receiver_unavailable"});
  const rows=await config.json(), row=Array.isArray(rows)?rows[0]:null;
  if(!row||typeof row.secret_sha256!=="string"||!equal(await digest(secret),row.secret_sha256))return json(401,{error:"unauthorized"});
  if(!row.enabled)return json(503,{error:"receiver_disabled"});
  if(Number(req.headers.get("content-length")||0)>cap)return json(413,{error:"payload_too_large"});
  const raw=await readBody(req);
  if(raw===null)return json(413,{error:"payload_too_large"});
  let data:Record<string,unknown>|null;
  try{data=obj(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));}catch{return json(400,{error:"invalid_json"});}
  if(!data)return json(400,{error:"invalid_envelope"});
  const nested=obj(data.event);const candidates=[data.eventType,data.event_type,data.type,data.name,data.event,nested?.type,nested?.name];
  const eventType=candidates.find(v=>typeof v==="string"&&supported.has(v))??"unknown";
  // No raw payloads, names, contact details, signatures, identifiers, document contents or payment amounts are stored.
  const result=await fetch(url+"/rest/v1/mc_vquip_event_receipts?on_conflict=payload_sha256",{
   method:"POST",headers:{...headers,Prefer:"resolution=ignore-duplicates,return=minimal"},
   body:JSON.stringify({payload_sha256:await digest(raw),body_bytes:raw.length,event_type:eventType,envelope_shape:shape(data),
   is_synthetic:data.test==="mco-receiver-smoke-test"})
  });
  if(!result.ok)return json(503,{error:"receipt_write_failed"});
  return json(202,{accepted:true,diagnostic_only:true});
 }catch{return json(503,{error:"receiver_unavailable"});}
});
