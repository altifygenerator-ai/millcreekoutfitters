import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {units} from '../public/catalog.js';
import {regions,unitRegions,areaRegions,regionStatus,completeMapAvailability,regionLink,spotLink,mapArtwork} from '../public/map-data.js';
test('all actual units map to unique artwork regions and media',()=>{
 assert.equal(unitRegions.length,20);
 assert.deepEqual(unitRegions.map(x=>x.key),units.map(x=>x.key));
 assert.equal(new Set(regions.map(x=>x.key)).size,regions.length);
 assert.equal(new Set(regions.map(x=>x.shape)).size,regions.length);
 for(const r of regions){assert.ok(r.shape.startsWith('M '));assert.ok(r.photo);assert.ok(r.caption);assert.ok(r.url.startsWith('https://www.millcreekoutfitters.com/'));}
 assert.equal(mapArtwork,'/media/campground-map.webp');
 assert.equal(createHash('sha256').update(fs.readFileSync('public'+mapArtwork)).digest('hex'),'b8791bb48faa497060306ec5c07b57f05c99091d2a456e6fad392d09fbf82c8d');
});
test('availability is strict and facility status independent',()=>{
 const r=unitRegions[0];
 assert.equal(regionStatus(r,null),'unknown');
 assert.equal(regionStatus(r,{}),'unknown');
 assert.equal(regionStatus(r,{[r.key]:true}),'available');
 assert.equal(regionStatus(r,{[r.key]:false}),'unavailable');
 assert.equal(regionStatus(r,{[r.key]:'true'}),'unknown');
 for(const a of areaRegions)assert.equal(regionStatus(a,{[a.key]:true}),'facility');
});
test('deep links carry selected dates',()=>assert.equal(regionLink('rv-1','2027-01-01','2027-01-03'),'/?unit=rv-1&start=2027-01-01&end=2027-01-03#stay'));

test('dedicated spot page carries the map selection and arrival/departure dates',()=>assert.equal(spotLink('rv-1','2027-01-01','2027-01-03'),'/spot.html?unit=rv-1&start=2027-01-01&end=2027-01-03'));

test('each accommodation locator highlights only its exact original map path',async()=>{
 const {unitLocator}=await import('../public/map-data.js');
 const all=unitRegions.map(unitLocator);
 assert.equal(new Set(all.map(x=>x.viewBox)).size,20);
 for(let i=0;i<all.length;i++){
  const l=all[i];assert.equal(l.shape,unitRegions[i].shape);
  const [x,y,w,h]=l.viewBox.split(' ').map(Number);
  assert.ok(x>=0&&y>=0&&x+w<=1536&&y+h<=768);
  const n=l.shape.match(/\d+(?:\.\d+)?/g).map(Number);
  assert.ok(n.filter((_,j)=>j%2===0).every(v=>v>=x&&v<=x+w));
  assert.ok(n.filter((_,j)=>j%2===1).every(v=>v>=y&&v<=y+h));
 }
 for(const r of areaRegions)assert.equal(unitLocator(r),null);
 for(const r of unitRegions)assert.match(r.caption,/example|Cabins at Mill Creek/i);
 assert.equal(unitRegions.find(r=>r.key==='cabin-e').photo,'/media/deluxe-double-queen-example.webp');
 assert.equal(unitRegions.find(r=>r.key==='cabin-f').photo,'/media/deluxe-double-queen-example.webp');
});

test('map accepts only complete exact-date boolean snapshots and preserves blocked named sites',()=>{
 const start='2027-02-05',end='2027-02-07';
 const all=Object.fromEntries(units.map(u=>[u.key,!['rv-1','cabin-f'].includes(u.key)]));
 const complete=completeMapAvailability({start,end,units:all},start,end);
 assert.deepEqual(complete,all);
 assert.equal(regionStatus(unitRegions.find(u=>u.key==='rv-1'),complete),'unavailable');
 assert.equal(regionStatus(unitRegions.find(u=>u.key==='cabin-a'),complete),'available');
 const partial={...all};delete partial['rv-1'];
 for(const bad of [{start,end,units:partial},{start,end,units:{...all,shower:true}},{start,end,units:{...all,'rv-1':'false'}},{start:'2027-02-04',end,units:all},{start,end,units:[]},null]){
  assert.equal(completeMapAvailability(bad,start,end),null);
 }
});
