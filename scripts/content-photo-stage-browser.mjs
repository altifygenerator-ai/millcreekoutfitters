import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {normalizePhoto} from '../lib/content-photo-stage.js';
const design='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',source='a'.repeat(40),root=resolve('public');
let enabled=false,posts=[],attachment=null,receipt=null,preview=null;
const draftRevision=crypto.randomUUID();
const srv=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
 if(url.pathname==='/api/challenge')return json(503,{});
 if(url.pathname==='/api/content-draft'){
  if(req.headers.authorization!=='Bearer fixture')return json(401,{});
  if(req.method==='GET'){
   const scope=url.searchParams.get('scope');if(scope==='photo-attachment'&&enabled)return json(200,{slot:url.searchParams.get('slot'),draftRevision,attachment,preview:attachment?preview:null,reviewOnly:true});
   return scope==='photo-stage'&&enabled?json(200,{enabled:true,design,source}):json(503,{});
  }
  const chunks=[];for await(const x of req)chunks.push(x);const b=JSON.parse(Buffer.concat(chunks).toString());posts.push(b);
  if(b.scope==='photo-attachment'){
   if(b.action==='attach'){assert.equal(b.expectedRevision,null);assert.equal(b.draftRevision,draftRevision);assert.deepEqual(b.asset,receipt);attachment={revision:crypto.randomUUID(),draftRevision,asset:receipt,stale:false};}
   else {assert.equal(b.action,'detach');assert.equal(b.expectedRevision,attachment.revision);attachment=null;}
   return json(200,{slot:b.slot,draftRevision,attachment,preview:attachment?preview:null,reviewOnly:true});
  }
  assert.equal(b.scope,'photo-stage');assert.equal(b.rightsConfirmed,true);const p=await normalizePhoto(b.base64);
  receipt={status:'staged-review-only',design,source,slot:b.slot,alt:b.alt,sha256:p.sha256,assetId:'c'.repeat(64),width:p.width,height:p.height,size:p.size};preview=p.data.toString('base64');return json(200,receipt);
 }
 const pathname=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;const file=resolve(root,'.'+pathname);
 if(!file.startsWith(root+'/'))return json(404,{});
 try{const bytes=await readFile(file);res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}catch{return json(404,{})}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
let browser;try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 const bytes=await sharp({create:{width:600,height:400,channels:3,background:'#b98236'}}).jpeg().toBuffer();
 for(const width of [1440,390]){enabled=false;posts=[];attachment=null;receipt=null;preview=null;const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/staff.html');
 await p.evaluate(async()=>{(await import('/content-draft.js')).setContentSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#content-panel').open=true;});
 const check=p.locator('#photo-stage-check'),form=p.locator('#photo-stage-form');await check.click();await p.getByText('Photo staging is not enabled for this session.').waitFor();assert.equal(await form.isVisible(),false);enabled=true;await check.click();await p.getByText('Private staging available for review.').waitFor();assert.equal(await form.isVisible(),true);
 await p.locator('#photo-stage-slot').selectOption('photo:cabins');await p.locator('#photo-stage-file').setInputFiles({name:'synthetic.jpg',mimeType:'image/jpeg',buffer:bytes});await p.locator('#photo-stage-alt').fill('Synthetic cabin photo');await p.locator('#photo-stage-rights').check();await p.locator('#photo-stage-submit').click();await p.getByText('Private photo verified',{exact:false}).waitFor();assert.equal(posts.length,1);assert.equal(posts[0].slot,'photo:cabins');assert.equal(posts[0].alt,'Synthetic cabin photo');assert.equal(posts[0].base64,bytes.toString('base64'));const box=await form.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,children:[...e.children].map(n=>({id:n.id,scroll:n.scrollWidth,client:n.clientWidth}))}));assert.ok(box.scroll<=box.client+2,JSON.stringify(box));assert.equal(await p.locator('#photo-stage-file').inputValue(),'');assert.deepEqual(errs,[]);
 await p.locator('#photo-attachment-load').click();await p.getByText('Saved draft ready for a private photo attachment.').waitFor();
 await p.locator('#photo-attachment-attach').click();await p.getByText('Private draft attachment verified.',{exact:false}).waitFor();
 const canvas=p.locator('#photo-attachment-preview');assert.ok(await canvas.isVisible());assert.equal(await canvas.getAttribute('aria-label'),'Synthetic cabin photo');
 await p.locator('#photo-attachment-load').click();await p.getByText('Private draft attachment verified.',{exact:false}).waitFor();assert.ok(await canvas.isVisible());
 p.once('dialog',d=>d.accept());await p.locator('#photo-attachment-detach').click();await p.getByText('Saved draft ready for a private photo attachment.').waitFor();assert.equal(await canvas.isVisible(),false);
 assert.equal(posts.length,3);
 await p.evaluate(async()=>{(await import('/content-draft.js')).resetContentDrafts();});assert.equal(await form.isVisible(),false);assert.equal(await check.isEnabled(),false);await p.close();console.log('Private photo staging browser '+width+'px passed.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
