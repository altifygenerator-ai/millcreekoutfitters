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
 try{const bytes=await readFile(file);const types={js:'text/javascript',css:'text/css',webp:'image/webp',woff2:'font/woff2',html:'text/html'};
 res.setHeader('Content-Type',types[path.split('.').at(-1)]||'application/octet-stream');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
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
    const b=await page.locator('.hero').evaluate(e=>({title:e.querySelector('h1').getBoundingClientRect().bottom,photo:e.querySelector('.cover').getBoundingClientRect().top,photoWidth:e.querySelector('.cover').getBoundingClientRect().width,width:innerWidth}));
    assert.ok(b.photo>b.title);assert.ok(b.photoWidth>=b.width-20);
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
  assert.deepEqual(errors,[]);await page.close();console.log('Bright guest layout passed at '+width+'px: fourteen routes, white headers, separate hero, original map, cabin interiors and booking destinations.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
