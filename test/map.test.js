import test from 'node:test';
import assert from 'node:assert/strict';
import {units} from '../public/catalog.js';
import {regions,unitRegions,areaRegions,regionStatus,regionLink,mapArtwork} from '../public/map-data.js';
test('all actual units map to unique artwork regions and media',()=>{
 assert.equal(unitRegions.length,20);
 assert.deepEqual(unitRegions.map(x=>x.key),units.map(x=>x.key));
 assert.equal(new Set(regions.map(x=>x.key)).size,regions.length);
 assert.equal(new Set(regions.map(x=>x.shape)).size,regions.length);
 for(const r of regions){assert.ok(r.shape.startsWith('M '));assert.ok(r.photo);assert.ok(r.caption);assert.ok(r.url.startsWith('https://www.millcreekoutfitters.com/'));}
 assert.ok(mapArtwork.includes('March%2B2026'));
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
