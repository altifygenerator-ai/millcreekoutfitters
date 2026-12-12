import test from 'node:test';import assert from 'node:assert/strict';import staff from '../api/staff.js';import session from '../api/session.js';
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('disabled by default; no calls to Supabase',async()=>{delete process.env.MCO_ENABLE_STAFF_READ;for(const [handler,method] of [[staff,'GET'],[session,'POST']]){const res=response();await handler({method,headers:{}},res);assert.equal(res.code,503);assert.equal(res.headers['Cache-Control'],'no-store');}});
test('wrong methods are rejected',async()=>{const res=response();await staff({method:'POST'},res);assert.equal(res.code,405);assert.equal(res.headers.Allow,'GET');});
