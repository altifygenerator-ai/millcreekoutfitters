// Authenticated diagnostic receiver for vQuip. Do not mark coverage/waivers verified from these events.
const supported = new Set([
"precheckin.documents.completed","launch.completed","end-rental.completed",
"manifest.manifest-product.product.assigned","manifest.manifest-product.product.unassigned",
"end-rental.employee-tip.created","end-rental.employee-tip.updated"
]);
const knownKeys = new Set(["event","eventType","event_type","eventName","event_name","name","type","id","eventId","event_id","timestamp","createdAt","occurredAt","data","payload","detail","reservation","reservationId","reservation_id","booking","bookingId","booking_id","manifest","manifestId","manifest_id","guest","guestId","guest_id","product","productId","product_id","companyId","company_id","status","items","metadata","version","source","test"]);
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

type Parsed = {data:Record<string,unknown>|null,batch?:Record<string,unknown>[],format:string,media_type:string,reason?:string,markers?:string[],observed_events?:string[]};
function mediaType(header:string|null){
 const mime=(header??"").split(";")[0].trim().toLowerCase();
 if(!mime)return "missing";
 return ["application/json","application/x-www-form-urlencoded","text/plain","application/xml","text/xml","multipart/form-data"].includes(mime)?mime:"other";
}
function recognizedType(data:Record<string,unknown>|null){
 const nested=obj(data?.event);const candidates=[data?.eventType,data?.event_type,data?.eventName,data?.event_name,data?.type,data?.name,data?.event,nested?.type,nested?.name];
 return candidates.find(v=>typeof v==="string"&&supported.has(v)) as string|undefined;
}
function parseWebhook(raw:Uint8Array,header:string|null):Parsed {
 const media_type=mediaType(header);
 let value:string;
 try { value=new TextDecoder("utf-8",{fatal:true}).decode(raw).trim(); }
 catch { return {data:null,format:"binary",media_type,reason:"invalid_utf8"}; }
 let decoded:unknown;
 try {
  decoded=JSON.parse(value);
  if(obj(decoded))return {data:obj(decoded),format:"json_object",media_type};
  // Observed vendor deliveries are JSON arrays of event envelopes. Bound batch size,
  // require every member to be an object with a supported event, and never execute a batch.
  if(Array.isArray(decoded)&&decoded.length>0&&decoded.length<=100&&decoded.every(v=>obj(v)&&recognizedType(obj(v)))){
   return {data:null,batch:decoded as Record<string,unknown>[],format:"json_array",media_type};
  }
  if(typeof decoded==="string"){
   try {const inner=obj(JSON.parse(decoded));if(inner)return {data:inner,format:"json_string_object",media_type};}catch{/* no executable parsing */}
  }
 }catch{/* investigate alternate encodings */}
 if(media_type==="application/x-www-form-urlencoded"||/^[A-Za-z][A-Za-z0-9_-]{0,31}=/.test(value)){
  // Accept only a single event name and JSON object if a form wrapping an event is present.
  const params=new URLSearchParams(value), form:Record<string,unknown>=Object.create(null);
  let duplicate=false;
  for(const [key,val] of params){
   if(!knownKeys.has(key))continue;
   if(Object.hasOwn(form,key)){duplicate=true;break;}
   if(["data","payload","detail","event"].includes(key)){
    try{form[key]=obj(JSON.parse(val))??val;}catch{form[key]=val;}
   }else form[key]=val;
  }
  if(!duplicate&&[form.eventType,form.event_type,form.eventName,form.event_name,form.type,form.name,form.event].some(v=>typeof v==="string"&&supported.has(v)))
   return {data:form,format:"form_encoded",media_type};
 }
 // Only known literals and syntax class are stored, never opaque body text or field values.
 const markers=[...knownKeys].filter(key=>new RegExp('(?:^|[\\s,{&\\[])["\\\']?'+key+'["\\\']?\\s*[:=]').test(value));
 const observed_events=[...supported].filter(name=>value.includes(name));
 const format=!value?"empty":Array.isArray(decoded)?"json_array":typeof decoded==="string"?"json_string":value.startsWith("{")?"object_like":value.startsWith("[")?"array_like":value.startsWith("<")?"xml_like":value.includes("=")?"key_value_like":"other_text";
 return {data:null,format,media_type,reason:raw.length?"unsupported_envelope":"empty_body",markers,observed_events};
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
  const parsed=parseWebhook(raw,req.headers.get("content-type"));
  const data=parsed.data;
  const events=parsed.batch?.map(v=>recognizedType(v)!);
  const eventType=events?.length?(new Set(events).size===1?events[0]:"unknown"):recognizedType(data)??"unknown";
  if(!raw.length){console.warn("vquip authenticated empty body",parsed.media_type);return json(400,{error:"empty_body"});}
  const envelope=parsed.batch?{format:parsed.format,media_type:parsed.media_type,event_count:parsed.batch.length,events:parsed.batch.map(v=>({event_type:recognizedType(v),...shape(v)}))}:data?{...shape(data),format:parsed.format,media_type:parsed.media_type}:{format:parsed.format,media_type:parsed.media_type,reason:parsed.reason,known_markers:parsed.markers??[],observed_event_names:parsed.observed_events??[]};
  // No raw payloads, names, contact details, signatures, identifiers, document contents or payment amounts are stored.
  const result=await fetch(url+"/rest/v1/mc_vquip_event_receipts?on_conflict=payload_sha256",{
   method:"POST",headers:{...headers,Prefer:"resolution=ignore-duplicates,return=minimal"},
   body:JSON.stringify({payload_sha256:await digest(raw),body_bytes:raw.length,event_type:eventType,envelope_shape:envelope,
   is_synthetic:parsed.batch?parsed.batch.every(v=>v.test==="mco-receiver-smoke-test"):data?.test==="mco-receiver-smoke-test"})
  });
  if(!result.ok)return json(503,{error:"receipt_write_failed"});
  if(!data&&!parsed.batch){console.warn("vquip authenticated envelope not parsed",JSON.stringify(envelope));return json(400,{error:"unsupported_envelope",diagnostic_recorded:true});}
  return json(202,{accepted:true,diagnostic_only:true});
 }catch{return json(503,{error:"receiver_unavailable"});}
});
