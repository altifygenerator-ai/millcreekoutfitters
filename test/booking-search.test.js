import test from 'node:test';
import assert from 'node:assert/strict';
import {units} from '../public/catalog.js';
import {availableStays,validSearchDates} from '../public/booking-search.js';
const start='2027-02-05',end='2027-02-07',all=Object.fromEntries(units.map(x=>[x.key,true]));
test('date-first search requires a complete matching snapshot and shows only exact available named stays',()=>{
 assert.equal(availableStays({start,end,units:all},start,end).length,20);
 const selected=availableStays({start,end,units:{...all,'rv-1':false,'cabin-f':false}},start,end);
 assert.equal(selected.length,18);assert.ok(!selected.some(x=>['rv-1','cabin-f'].includes(x.key)));
 assert.equal(availableStays({start,end,units:Object.fromEntries(units.map(u=>[u.key,false]))},start,end).length,0);
});
test('missing, extra, malformed and mismatched inventory responses remain unknown',()=>{
 const partial={...all};delete partial['rv-1'];
 for(const x of [{start,end,units:partial},{start,end,units:{...all,unknown:true}},{start,end,units:{...all,'rv-1':'true'}},{start:'2027-02-04',end,units:all},null])assert.equal(availableStays(x,start,end),null);
});
test('booking dates honor local Arkansas day and reject impossible, reversed or long ranges',()=>{
 const now=new Date('2027-02-05T03:00:00Z');
 assert.ok(validSearchDates('2027-02-04',end,now));
 for(const [a,b] of [['2027-02-03',end],[start,start],['2027-02-30',end],[start,'2029-01-01']])assert.ok(!validSearchDates(a,b,now));
});
