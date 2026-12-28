/**
 * Read-only local pre-cutover inventory. This checks actual static entry files,
 * not Vercel routing, content equivalence, links, indexing or approval.
 * Run --require-complete to fail if any original path lacks an entry.
 */
import {existsSync,readFileSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const repo=fileURLToPath(new URL('../',import.meta.url));
const {routes,source,observedOn}=JSON.parse(readFileSync(path.join(repo,'docs/legacy-route-inventory.json'),'utf8'));
const names=new Set();
let restored=0,missing=0;
console.log('Original sitemap:',source,'observed',observedOn);
for(const route of routes){
 if(typeof route.path!=='string'||!/^\/[a-z0-9/-]*$/.test(route.path)||names.has(route.path))throw Error('Invalid or duplicate legacy path');
 names.add(route.path);
 const base=path.join(repo,'public',route.path.slice(1));
 const candidates=route.path==='/'?[path.join(base,'index.html')]:[path.join(base,'index.html'),base+'.html'];
 const exists=candidates.find(f=>existsSync(f)&&statSync(f).isFile());
 if(exists){restored++;console.log('STATIC ENTRY',route.path,'->',path.relative(repo,exists));}
 else{missing++;console.log(route.kind==='legal'?'LEGAL REVIEW':route.kind==='archive'?'ARCHIVE REVIEW':'MISSING',route.path);}
}
console.log(`${restored}/${routes.length} original paths have static entries; ${missing} outstanding.`);
if(process.argv.includes('--require-complete')&&missing)process.exitCode=1;
