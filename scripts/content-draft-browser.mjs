import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {INTRO_PAGES} from '../public/content-intro-baseline.js';
let drafts={},denied=false,posts=[];
const root=resolve('public');
const srv=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'), path=url.pathname;
 const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
 if(path==='/api/challenge')return json(503,{});
 if(path==='/api/content-draft'){
   if(req.headers.authorization!=='Bearer fixture')return json(401,{});
   let p=url.searchParams.get('page');
   if(req.method==='POST'){
     let buf='';for await(const x of req)buf+=x;const b=JSON.parse(buf);posts.push(b);p=b.page;
     if(denied)return json(409,{});
     assert.equal(b.expectedRevision,drafts[p]?.revision??null);
     drafts[p]={headline:b.headline,intro:b.intro,revision:crypto.randomUUID(),sourceVersion:INTRO_PAGES[p].sourceVersion};
   }
   const base=INTRO_PAGES[p];return json(200,{page:p,baseline:{headline:base.headline,intro:base.intro},draft:drafts[p]??null});
 }
 const file=resolve(root,'.'+path);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  drafts={};denied=false;posts=[];
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/staff.html');
  await page.evaluate(async()=>{(await import('/content-draft.js')).setContentSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#content-panel').open=true;});
  const load=page.locator('#content-load'),save=page.locator('#content-save'),head=page.locator('#content-form input'),intro=page.locator('#content-form textarea');
  await load.click();await page.getByText('Original copy loaded. No draft saved.').waitFor();
  assert.equal(await head.evaluate(e=>e.value),INTRO_PAGES.home.headline);assert.equal(await save.isEnabled(),false);
  await head.fill('Trail weekend');await intro.fill('Meet us in Combs.');
  assert.equal(await page.locator('#content-preview-heading').textContent(),'Trail weekend');
  assert.equal(await page.locator('#content-page').isEnabled(),false);
  await save.click();await page.getByText('Draft saved for review. Guest website unchanged.').waitFor();assert.equal(posts.length,1);
  await load.click();await page.getByText('Saved draft loaded.').waitFor();assert.equal(await head.evaluate(e=>e.value),'Trail weekend');
  await head.fill('<img src=x>');assert.equal(await page.locator('#content-preview-heading img').count(),0);
  await head.fill('Second edit');denied=true;await save.click();await page.getByText('Save not confirmed.',{exact:false}).waitFor();assert.equal(await save.isEnabled(),false);assert.equal(await head.evaluate(e=>e.value),'Second edit');
  page.once('dialog',d=>d.dismiss());await load.click();assert.equal(await head.evaluate(e=>e.value),'Second edit');
  page.once('dialog',d=>d.accept());await load.click();await page.getByText('Saved draft loaded.').waitFor();
  await page.locator('#content-page').selectOption('cabins');await load.click();await page.getByText('Original copy loaded. No draft saved.').waitFor();
  assert.equal(await head.evaluate(e=>e.value),INTRO_PAGES.cabins.headline);
  denied=false;await page.locator('#content-page').selectOption('faq');await load.click();await page.getByText('Original copy loaded. No draft saved.').waitFor();
  assert.equal(await head.inputValue(),INTRO_PAGES.faq.headline);await head.fill('Questions before your visit');await save.click();
  await page.getByText('Draft saved for review. Guest website unchanged.').waitFor();
  await load.click();await page.getByText('Saved draft loaded.').waitFor();assert.equal(await head.inputValue(),'Questions before your visit');
  await page.locator('#content-page').selectOption('what-to-wear-utv-rental-ozarks');await load.click();await page.getByText('Original copy loaded. No draft saved.').waitFor();
  assert.equal(await intro.inputValue(),'A practical packing list for a day on the Ozark trails.');

  await page.evaluate(async()=>{(await import('/content-draft.js')).resetContentDrafts();});
  assert.equal(await page.locator('#content-editor').isVisible(),false);assert.equal(await load.isEnabled(),false);assert.deepEqual(errors,[]);
  await page.close();console.log('Staff copy draft fixture passed at '+width+'px: baseline, preview, save, reload, stale error, discard, page switch and reset.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}

// Extend existing hosted staff-editor browser gate with the section draft fixture.
await import('./content-section-browser.mjs');

// Private and separately gated combined CMS release preview fixture.
await import('./content-release-browser.mjs');
