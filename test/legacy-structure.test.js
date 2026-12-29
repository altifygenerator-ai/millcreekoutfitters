import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const publicDir=new URL('../public/',import.meta.url);
const {routes}=JSON.parse(readFileSync(new URL('../docs/legacy-route-inventory.json',import.meta.url),'utf8'));
const page=route=>readFileSync(new URL(route.replace(/^\//,'').replace(/\/$/,'')+(route==='/'?'':'/')+'index.html',publicDir),'utf8');
const canonical=x=>x.replace(/\/$/,'')||'/';
test('all original sitemap paths are reachable through real navigation and have one guest title',()=>{
 const graph=new Map();
 assert.equal(routes.length,38);
 for(const {path} of routes){
  const html=page(path);
  assert.equal((html.match(/<h1(?:>|\s)/g)||[]).length,1,path);
  assert.match(html,/<meta name="robots" content="noindex,nofollow"/,path);
  const links=[...html.matchAll(/<a\b[^>]*\bhref=["'](\/[^"']*|\/)["']/g)].map(m=>canonical(new URL(m[1],'https://preview.invalid').pathname));
  graph.set(path,links);
  for(const link of links){
   assert.ok(link==='/'||existsSync(new URL(link.slice(1),publicDir)),path+' broken local link '+link);
  }
  for(const legal of routes.filter(r=>r.kind==='legal'))assert.ok(links.includes(legal.path),path+' missing policy '+legal.path);
 }
 const seen=new Set(['/']);for(const path of seen){for(const link of graph.get(path)||[])seen.add(link);}
 for(const {path} of routes)assert.ok(seen.has(path),path+' inaccessible from home');
});
test('policy paths reference current verified sources without claiming new checkout terms',()=>{
 for(const [path,url] of Object.entries({
  '/terms-of-service':'https://policies.termageddon.com/api/policy/TVhwTE0yeFNkRkpHYW5OQ1FYYzlQUT09',
  '/privacy-policy':'https://policies.termageddon.com/api/policy/UlVkSGJWWTRNRkpXZEZSdFFWRTlQUT09',
  '/disclaimer':'https://policies.termageddon.com/api/policy/YTBObGJtbHdNVEpRVFROcGVFRTlQUT09',
  '/cookie-policy':'https://www.millcreekoutfitters.com/cookie-policy'
 })){
  const html=page(path);assert.ok(html.includes('href="'+url+'"'),path);
  assert.match(html,/existing website and booking process/);
  assert.doesNotMatch(html,/<iframe\b|<script\b|<form\b/);
 }
 for(const path of ['/contact','/gallery']){
  const html=page(path);
  assert.ok(html.includes('https://www.facebook.com/profile.php?id=100068264833107'));
  assert.ok(html.includes('https://www.instagram.com/mill_creek_outfitters_/'));
 }
});
