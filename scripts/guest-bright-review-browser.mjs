import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('public');
const srv=createServer(async(req,res)=>{
 let path=new URL(req.url,'http://localhost').pathname;
 if(path.startsWith('/api/')){res.statusCode=503;return res.end('{}');}
 if(path.endsWith('/'))path+='index.html';
 if(!path.slice(path.lastIndexOf('/')).includes('.'))path+='/index.html';
 const file=resolve(root,'.'+path);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);const types={js:'text/javascript',css:'text/css',webp:'image/webp',mp4:'video/mp4',woff2:'font/woff2',html:'text/html'};
 res.setHeader('Content-Type',types[path.split('.').at(-1)]||'application/octet-stream');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
const {routes}=JSON.parse(await readFile('docs/legacy-route-inventory.json','utf8'));
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:920}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  for(const route of ['/','/cabins','/lodging','/guided-tours','/utv-rentals','/camping-and-rv-sites','/about','/things-to-do','/book.html','/about-the-property','/lodging/deluxe-cabin-double-queen','/lodging/deluxe-cabin-single-queen','/lodging/bunk-cabins','/lodging/rustic-cabins']){
   await page.goto(origin+route);await page.locator('h1').waitFor();await page.evaluate(()=>document.fonts.ready.then(()=>true));
   assert.equal(await page.locator('h1').count(),1,route);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),route+' overflow at '+width);
   const header=page.locator('header').first();
   assert.equal(await header.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)',route+' header');
   if(route==='/'){
    const b=await page.locator('.hero').evaluate(e=>({title:e.querySelector('h1').getBoundingClientRect(),photo:e.querySelector('.hero-media').getBoundingClientRect(),split:document.body.classList.contains('direction-split'),width:innerWidth}));
    if(width===390)assert.ok(b.photo.bottom<=b.title.top);
    else if(b.split)assert.ok(b.photo.right<=b.title.left);
    else assert.ok(b.photo.top>b.title.bottom);
    if(!b.split||width===390)assert.ok(b.photo.width>=b.width-20);
    const color=await page.evaluate(()=>({
      strip:getComputedStyle(document.querySelector('.contact-strip')).backgroundColor,
      primary:getComputedStyle(document.querySelector('.mast .button')).backgroundColor,
      primaryText:getComputedStyle(document.querySelector('.mast .button')).color,
      cabins:getComputedStyle(document.querySelector('.hero .outline')).backgroundColor,
      cabinsText:getComputedStyle(document.querySelector('.hero .outline')).color,
      reserve:getComputedStyle(document.querySelector('.reserve')).backgroundColor
    }));
    assert.deepEqual(color,{strip:'rgb(192, 57, 43)',primary:'rgb(192, 57, 43)',primaryText:'rgb(255, 255, 255)',cabins:'rgb(107, 212, 235)',cabinsText:'rgb(37, 37, 37)',reserve:'rgb(243, 244, 245)'});
    const video=page.locator('#hero-video'),toggle=page.locator('#hero-video-toggle');
    assert.equal(await video.evaluate(v=>v.muted&&v.playsInline&&v.loop),true);
    if(width===390){
      assert.equal(await video.getAttribute('src'),null);
      await toggle.click();
    }
    await page.waitForFunction(()=>{const v=document.querySelector('#hero-video');return !v.paused&&v.currentTime>0;},null,{timeout:10000});
    assert.equal(await video.evaluate(v=>v.videoWidth),960);
    await toggle.click();await page.waitForFunction(()=>document.querySelector('#hero-video').paused);
    assert.equal(await toggle.getAttribute('aria-label'),'Play Mill Creek video');
    assert.equal(await page.locator('#map-overlay path').count(),30);
    assert.equal(await page.locator('.mast .button').getAttribute('href'),'/book.html');
    if(width===390){await page.locator('#menu').click();assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'true');await page.locator('#menu').click();}
   }
   if(route==='/cabins')assert.match(await page.locator('.guest-page-intro>img').getAttribute('src'),/deluxe-double-queen-example/);
   if(route==='/lodging')assert.match(await page.locator('.guest-card-grid article img').first().getAttribute('src'),/deluxe-double-queen-example/);
   if(route==='/about-the-property'){
    assert.equal(await page.locator('.amenity-grid article').count(),5);
    const mapArt=page.locator('.guest-map-art');await mapArt.scrollIntoViewIfNeeded();await mapArt.waitFor({state:'visible'});
    assert.equal(await mapArt.evaluate(e=>e.closest('a').getAttribute('href')),'/#stay');
    assert.match(await page.locator('.amenity-supply').innerText(),/Fuel, ice, beer, firewood and propane/);
    assert.equal(await page.locator('.amenity-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),width===390?1:2);
   }
   if(route==='/cabins'){
    assert.equal(await page.locator('.guest-card-grid article').count(),4);
    const photos=await page.locator('.guest-card-grid article img').evaluateAll(nodes=>nodes.map(e=>({src:e.getAttribute('src'),fit:getComputedStyle(e).objectFit})));
    assert.deepEqual(photos.map(x=>x.src),['/media/deluxe-double-queen-example.webp','/media/deluxe-single-queen-example.webp','/media/bunk-cabin-example.webp','/media/rustic-cabin-example.webp']);
    assert.ok(photos.every(x=>x.fit==='contain'));
    assert.equal(await page.locator('.cabin-features li').count(),6);
   }
   if(route.startsWith('/lodging/')){
    const photo=page.locator('.guest-page-intro>img');
    assert.match(await photo.getAttribute('src'),/-example\.webp$/);
    assert.ok(await page.locator('.cabin-image-caption').isVisible());
   }
   if(route==='/book.html')assert.ok(await page.locator('#booking-form').isVisible());
  }
  for(const {path} of routes){
   const result=await page.goto(origin+path);assert.equal(result.status(),200,path);
   assert.equal(await page.locator('h1').count(),1,path);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),path+' legacy overflow '+width);
   assert.equal(await page.locator('.policy-footer a').count(),4,path);
   assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)',path+' white canvas');
   assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).color),'rgb(37, 37, 37)',path+' graphite text');
   assert.equal(await page.locator('footer').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(37, 37, 37)',path+' graphite footer');
   const button=page.locator('header .button').first();
   assert.ok(await button.count(),path+' booking action');
   assert.equal(await button.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(192, 57, 43)',path+' original red booking action');
   assert.equal(await button.evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)',path+' white CTA text');
  }
  await page.goto(origin+'/book.html');
  assert.equal(await page.locator('#booking-form').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(243, 244, 245)');
  await page.goto(origin+'/spot.html?unit=cabin-a');
  assert.equal(await page.locator('.spot-header').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
  assert.equal(await page.locator('.spot-header .button').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(192, 57, 43)');
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto(origin+'/');
  assert.equal(await page.locator('#hero-video').getAttribute('src'),null);
  assert.equal(await page.locator('#hero-video-toggle').getAttribute('aria-label'),'Play Mill Creek video');
  assert.deepEqual(errors,[]);await page.close();console.log('Bright guest layout passed at '+width+'px: 38 original routes plus fourteen detailed checks, white headers and original red/cyan palette, separate hero, silent playback, pause and reduced motion, original map, cabin interiors and booking destinations.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
