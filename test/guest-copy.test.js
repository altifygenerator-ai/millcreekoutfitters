import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {regions} from '../public/map-data.js';
const publicDir = new URL('../public/',import.meta.url);
const get = file=>fs.readFileSync(new URL(file,publicDir),'utf8');
const paths = [
  '', 'guided-tours','utv-rentals','lodging','cabins','camping-and-rv-sites',
  'about-the-property','about','faq','contact','gallery','food-and-essentials',
  'group-tours','ride-your-own','ozark-trail-map','mill-creek-ohv-trail-system',
  'things-to-do','ozark-st-francis-national-forest-ohv-trail-system',
  'lodging/bunk-cabins','lodging/rustic-cabins','lodging/deluxe-cabin-double-queen',
  'lodging/deluxe-cabin-single-queen','camping/full-hookup-rv-sites','camping/water-and-electric-rv-tent-sites',
  'activity/blue-loop-scenic-tour','activity/frog-bayou-falls-tour','activity/60-foot-mountain-fork-creek-falls-tour',
  'activity/oark-loop-full-day-tour','bigfoot-tracks-and-ozark-heritage-tour'
];
const page = route=>get((route?route+'/':'')+'index.html');
test('original guest route files retain one title, noindex and local photos',()=>{
  for(const route of paths){
    const html=page(route);
    assert.match(html,/<meta name="robots" content="noindex,nofollow"/,route);
    assert.equal((html.match(/<h1[> ]/g)||[]).length,1,route);
    for(const image of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/g)){
      assert.ok(image[1].startsWith('/media/'),route+' remote photo '+image[1]);
      assert.ok(fs.existsSync(new URL(image[1].slice(1),publicDir)),route+' missing '+image[1]);
    }
    // The public copy uses confirmed existing booking links, not a new checkout or new public rates.
    assert.doesNotMatch(html,/\$\d|<form[^>]*method="post"|<iframe\b/i,route);
    if(route)assert.doesNotMatch(html,/<video\b/i,route);
    else {
      assert.equal((html.match(/<video\b/g)||[]).length,1);
      assert.match(html,/<video[^>]+muted[^>]+loop[^>]+playsinline[^>]+preload="none"[^>]+data-src="\/media\/mill-creek-hero.mp4"/);
    }
  }
});
test('original homepage and detail CTAs target exact existing Peek products',()=>{
  const base='https://book.peek.com/s/30e24e44-8db0-4700-8b3c-3335150a776c/';
  for(const id of ['klyyD','zlBBM','B0KN3'])assert.ok(page('').includes(base+id),id);
  for(const [route,id] of Object.entries({
    'activity/blue-loop-scenic-tour':'mYOzN','activity/frog-bayou-falls-tour':'B0PqA',
    'activity/60-foot-mountain-fork-creek-falls-tour':'PW2vw','activity/oark-loop-full-day-tour':'aDZyl',
    'bigfoot-tracks-and-ozark-heritage-tour':'dmlyO','utv-rentals':'173kK',
    'lodging/bunk-cabins':'AdweR','lodging/rustic-cabins':'pxypB','lodging/deluxe-cabin-double-queen':'klrNK',
    'lodging/deluxe-cabin-single-queen':'3yWjA','camping/full-hookup-rv-sites':'YEoxl',
    'camping/water-and-electric-rv-tent-sites':'dd8Xj'
  }))assert.ok(page(route).includes(base+id),route);
});
test('original guest details are represented without guessing deluxe assignment or creating a price promise',()=>{
  assert.match(page(''),/Your #1 Weekend Riding Destination in Northwest Arkansas/);
  assert.match(page('about'),/My name is Silas and I am the founder of Mill Creek Outfitters/);
  for(const route of ['lodging/bunk-cabins','lodging/rustic-cabins','lodging/deluxe-cabin-double-queen','lodging/deluxe-cabin-single-queen']){
    assert.match(page(route),/bring your own bedding and towels/i,route);
    assert.match(page(route),/Check-in: 3:00 PM. Check-out: 11:00 AM/i,route);
  }
  assert.match(page('bigfoot-tracks-and-ozark-heritage-tour'),/7–8 hours.*12 hours/);
  assert.match(page('camping/full-hookup-rv-sites'),/ask about exact site dimensions/i);
  assert.match(page('utv-rentals'),/2-, 4- and 5-seat options/);
});
test('map detail links and original-category example images are local and verified',()=>{
  for(const region of regions){
    assert.ok(region.photo.startsWith('/media/'),region.key);
    assert.ok(fs.existsSync(new URL(region.photo.slice(1),publicDir)),region.key);
    assert.ok(region.page.startsWith('/'),region.key);
    assert.ok(fs.existsSync(new URL(region.page.slice(1)+'/index.html',publicDir)),region.key);
    if(['cabin-e','cabin-f'].includes(region.key))assert.match(region.caption,/Example of a deluxe cabin interior.*confirm the E\/F bed layout/i);
  }
  const original=fs.readFileSync(new URL('media/campground-map.webp',publicDir));
  assert.equal(createHash('sha256').update(original).digest('hex'),'b8791bb48faa497060306ec5c07b57f05c99091d2a456e6fad392d09fbf82c8d');
});
