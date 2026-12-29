import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=route=>fs.readFileSync('public/'+route+'/index.html','utf8');
test('property amenities keep actual source facilities and preserve interactive map and booking paths',()=>{
 const page=read('about-the-property');assert.match(page,/Campground Amenities/);for(const f of ['Cabins, RV sites and tent camping','Wi-Fi is available','Showers, restrooms and RV dump access','central campfire','Mill Creek OHV trail system is directly across the road','Fuel, ice, beer, firewood and propane'])assert.ok(page.includes(f),f);
 assert.ok(page.includes('href="/#stay"'));assert.ok(page.includes('href="/lodging"'));
});
test('all four original cabin categories retain interior image and exact booking product',()=>{
 const cards=read('cabins');const defs=[['deluxe-cabin-double-queen','deluxe-double-queen-example.webp','klrNK'],['deluxe-cabin-single-queen','deluxe-single-queen-example.webp','3yWjA'],['bunk-cabins','bunk-cabin-example.webp','AdweR'],['rustic-cabins','rustic-cabin-example.webp','pxypB']];
 for(const [slug,img,peek] of defs){const page=read('lodging/'+slug);assert.ok(page.includes('/media/'+img));assert.ok(cards.includes('/media/'+img));assert.ok(page.includes('/'+peek+'"'));assert.ok(page.includes('Interior shown is a cabin category example.'));assert.ok(fs.existsSync('public/media/'+img));}
});
