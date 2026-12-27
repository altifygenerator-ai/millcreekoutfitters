import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {units} from '../public/catalog.js';
import {regions,unitRegions,areaRegions,regionStatus,regionLink,spotLink,mapArtwork} from '../public/map-data.js';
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
