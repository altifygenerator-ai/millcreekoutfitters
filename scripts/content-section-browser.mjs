import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {SECTION_SLOTS,sectionBaseline} from '../public/content-section-baseline.js';
let drafts=new Map(),posts=[],deny=false;
const root=resolve('public');
const srv=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
 if(url.pathname==='/api/challenge')return json(503,{});
 if(url.pathname==='/api/content-draft'){
  if(req.headers.authorization!=='Bearer fixture')return json(401,{});
  let slot=url.searchParams.get('slot');
  if(req.method==='POST'){
   let buf='';for await(const x of req)buf+=x;
   const b=JSON.parse(buf);posts.push(b);slot=b.slot;
   if(deny)return json(409,{});
   const s=sectionBaseline(slot);assert.equal(b.expectedRevision,drafts.get(slot)?.revision??null);
   drafts.set(slot,{title:b.title,body:b.body,photo:b.photo,sourceVersion:s.sourceVersion,revision:crypto.randomUUID()});
  }
  const s=sectionBaseline(slot);if(!s)return json(400,{});
  return json(200,{slot,baseline:{title:s.title,body:s.body,photo:s.photo,sourceVersion:s.sourceVersion},draft:drafts.get(slot)??null});
 }
 const pathname=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
 const file=resolve(root,'.'+pathname);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 // Confirm the manifest is literal source from actual DOM, not guessed or generated body text.
 const verify=await browser.newPage({javaScriptEnabled:false});
 await verify.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 for(const p of new Set(Object.values(SECTION_SLOTS).map(b=>b.page))){
  await verify.goto(origin+(p==='home'?'/':'/'+p+'/'));
  for(const [slot,b] of Object.entries(SECTION_SLOTS).filter(([,b])=>b.page===p)){
   const node=verify.locator(b.selector);assert.equal(await node.count(),1,slot);
   const normalize=s=>s.replace(/\s+/g,' ').trim();
   assert.equal(normalize(b.kind==='gallery'?await node.locator('img').getAttribute('alt'):await node.locator(b.kind==='faq'?'summary':b.photo===null?'h2':'h3').first().textContent()),b.title,slot);
   assert.equal(normalize(await node.locator(b.kind==='gallery'?'figcaption':'p').first().textContent()),b.body,slot);
   if(b.photo!==null){assert.equal(await node.locator('img').first().getAttribute('src'),'/media/'+b.photo);assert.equal(await node.locator('img').first().getAttribute('alt'),b.choices[0][1]);}
  }
 }
 await verify.close();
 for(const width of [1440,390]){
  drafts=new Map();posts=[];deny=false;
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await p.goto(origin+'/staff.html');
  await p.evaluate(async()=>{(await import('/content-draft.js')).setContentSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#content-panel').open=true;});
  const load=p.locator('#section-load'),save=p.locator('#section-save'),title=p.locator('#section-title'),body=p.locator('#section-body'),photo=p.locator('#section-photo'),pages=p.locator('#section-page'),slots=p.locator('#section-slot');
  await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await title.inputValue(),'Guided UTV Tours');assert.equal(await save.isEnabled(),false);
  await title.fill('<img src=x>');assert.equal(await p.locator('#section-preview-title img').count(),0);assert.equal(await save.isEnabled(),false);
  await title.fill('Ride the trails');await body.fill('Meet in Combs.');await photo.selectOption('blue-loop.webp');
  assert.equal(await p.locator('#section-preview-photo').getAttribute('src'),'/media/blue-loop.webp');
  assert.equal(await p.locator('#section-preview-title').textContent(),'Ride the trails');
  assert.equal(await slots.isEnabled(),false);
  await save.click();await p.getByText('Section draft saved. Guest website unchanged.').waitFor();assert.equal(posts.length,1);
  await load.click();await p.getByText('Saved section draft loaded.').waitFor();assert.equal(await title.inputValue(),'Ride the trails');
  await title.fill('Second edit');deny=true;await save.click();await p.getByText('Save not confirmed. Copy edits if needed', {exact:false}).waitFor();
  assert.equal(await save.isEnabled(),false);assert.equal(await title.inputValue(),'Second edit');
  p.once('dialog',d=>d.dismiss());await load.click();assert.equal(await title.inputValue(),'Second edit');
  p.once('dialog',d=>d.accept());await load.click();await p.getByText('Saved section draft loaded.').waitFor();
  await pages.selectOption('cabins');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await photo.locator('option').count(),1);assert.equal(await title.inputValue(),'Deluxe Cabin - Double Queen');
  await pages.selectOption('about');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await photo.isVisible(),false);assert.equal(await p.locator('#section-preview-photo').isVisible(),false);
  await pages.selectOption('food-and-essentials');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await title.inputValue(),'Combs Cafe & General Store');assert.equal(await photo.isVisible(),false);
  await body.fill('Owner-reviewed cafe description.');deny=false;await save.click();await p.getByText('Section draft saved. Guest website unchanged.').waitFor();
  await pages.selectOption('ride-your-own');await slots.selectOption('ride-your-own:frog-bayou');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await photo.locator('option').count(),2);
  await photo.selectOption('frog-falls-family.webp');assert.equal(await p.locator('#section-preview-photo').getAttribute('src'),'/media/frog-falls-family.webp');
  await save.click();await p.getByText('Section draft saved. Guest website unchanged.').waitFor();
  await load.click();await p.getByText('Saved section draft loaded.').waitFor();
  assert.equal(await photo.inputValue(),'frog-falls-family.webp');
  assert.equal(await p.locator('#section-preview').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
  await pages.selectOption('faq');await slots.selectOption('faq:are-waterfalls-always-flowing');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  assert.equal(await title.inputValue(),'Are waterfalls always flowing?');assert.equal(await photo.isVisible(),false);
  assert.equal(await title.evaluate(e=>e.labels[0].textContent.trim()),'Question');await body.fill('Water depends on rainfall.');await save.click();await p.getByText('Section draft saved. Guest website unchanged.').waitFor();
  await pages.selectOption('gallery');await slots.selectOption('gallery:photo-1');await load.click();await p.getByText('Original section loaded. No draft saved.').waitFor();
  await photo.selectOption('campground-overview.webp');assert.equal(await title.inputValue(),'Aerial view of the campground');await title.fill('Campground viewed from above');await body.fill('A view over camp');assert.equal(await p.locator('#section-preview-photo').getAttribute('alt'),'Campground viewed from above');
  await save.click();await p.getByText('Section draft saved. Guest website unchanged.').waitFor();await load.click();await p.getByText('Saved section draft loaded.').waitFor();assert.equal(await body.inputValue(),'A view over camp');assert.equal(await photo.inputValue(),'campground-overview.webp');
  await p.evaluate(async()=>{(await import('/content-draft.js')).resetContentDrafts();});
  assert.equal(await p.locator('#section-editor').isVisible(),false);assert.equal(await load.isEnabled(),false);assert.deepEqual(errs,[]);
  await p.close();console.log('Staff section fixture '+width+'px passed: baseline DOM, preview image and text, save/reload, invalid text, stale and reset.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
