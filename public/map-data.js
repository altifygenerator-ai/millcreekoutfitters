import { units } from './catalog.js';
const local = '/media/';
const original = 'https://www.millcreekoutfitters.com';
export const mapArtwork = '/media/campground-map.webp';
const full = { photo: local+'full-hookup-example.webp', page:'/camping/full-hookup-rv-sites', caption:'Example of a full hookup site', url:original+'/camping/full-hookup-rv-sites' };
const overview = local+'campground-overview.webp';
const water = { photo:local+'water-electric-example.webp',page:'/camping/water-and-electric-rv-tent-sites', caption:'Example of the water and electric sites',url:original+'/camping/water-and-electric-rv-tent-sites' };
const bunk = {photo:local+'bunk-cabin-example.webp',page:'/lodging/bunk-cabins',caption:'Bunk cabin interior example (A or B)',url:original+'/lodging/bunk-cabins'};
const rustic = {photo:local+'rustic-cabin-example.webp',page:'/lodging/rustic-cabins',caption:'Rustic cabin interior example (C or D)',url:original+'/lodging/rustic-cabins'};
const deluxe = {photo:local+'deluxe-double-queen-example.webp',page:'/cabins',caption:'Example of a deluxe cabin interior; confirm the E/F bed layout before booking',url:original+'/cabins'};
export function unitMedia(unit){ return unit.kind==='rv'?(unit.type==='Full hookup'?full:water):unit.type==='Bunk'?bunk:unit.type==='Rustic'?rustic:deluxe; }
// Coordinates are in the original 1536 × 768 artwork, not geographical coordinates.
const rvShapes = {
  1:'M 854 405 L 886 405 L 908 482 Q 912 507 892 508 Q 878 508 873 491 Z',
  2:'M 798 405 L 830 405 L 851 483 Q 855 507 835 508 Q 820 508 816 491 Z',
  3:'M 742 405 L 774 405 L 794 483 Q 798 507 779 508 Q 765 508 760 491 Z',
  4:'M 686 405 L 718 405 L 738 483 Q 742 507 723 508 Q 709 508 704 491 Z',
  5:'M 630 405 L 662 405 L 682 483 Q 686 507 667 508 Q 653 508 648 491 Z',
  6:'M 573 405 L 606 405 L 625 483 Q 629 507 610 508 Q 596 508 591 491 Z',
  7:'M 517 405 L 549 405 L 569 483 Q 573 507 554 508 Q 540 508 535 491 Z',
  8:'M 461 405 L 493 405 L 513 483 Q 517 507 498 508 Q 484 508 479 491 Z',
  9:'M 405 405 L 437 405 L 457 483 Q 461 507 442 508 Q 428 508 423 491 Z',
  10:'M 360 409 L 388 409 L 391 488 Q 391 508 376 508 Q 362 508 362 491 Z',
  11:'M 319 404 L 347 404 L 347 490 Q 347 508 332 508 Q 318 508 318 490 Z',
  12:'M 496 130 Q 491 109 510 109 Q 524 109 528 128 L 549 220 L 515 220 Z',
  13:'M 551 130 Q 547 109 566 109 Q 580 109 584 128 L 605 220 L 571 220 Z',
  14:'M 607 130 Q 603 109 622 109 Q 636 109 640 128 L 661 220 L 627 220 Z'
};
const cabinShape=(x)=>'M '+(x-25)+' 123 L '+(x-2)+' 109 L '+(x+19)+' 118 L '+(x+25)+' 178 L '+(x+26)+' 205 L '+(x-25)+' 205 Z';
export const unitRegions=Object.freeze(units.map(u=>({...u,...unitMedia(u),shape:u.kind==='rv'?rvShapes[Number(u.key.slice(3))]:cabinShape({a:978,b:923,c:868,d:813,e:758,f:703}[u.key.at(-1)])})));
const area=(key,label,detail,shape,url=original+'/about-the-property',photo=overview,caption='Campground overview')=>({key,label,detail,shape,url,page:new URL(url).pathname,photo,caption,kind:'area'});
// Each accommodation gets its exact locator from the same original map path.
export function unitLocator(region){
  if(!region || region.kind==='area' || !unitRegions.some(u=>u.key===region.key && u.shape===region.shape))return null;
  const numbers=region.shape.match(/\d+(?:\.\d+)?/g).map(Number);
  const xs=numbers.filter((_,i)=>i%2===0),ys=numbers.filter((_,i)=>i%2===1);
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
  const w=256,h=170;
  return {viewBox:[Math.max(0,Math.min(1536-w,cx-w/2)),Math.max(0,Math.min(768-h,cy-h/2)),w,h].join(' '),shape:region.shape};
}
export const areaRegions=Object.freeze([
 area('shower','Shower house','Shared bathhouse for campground guests.','M 1068 78 H 1140 V 135 H 1068 Z',original+'/about-the-property',local+'bathhouse-example.webp','Mill Creek bathhouse'),
 area('dump','Dump station','Dump access for RV guests.','M 1040 151 H 1159 V 192 H 1040 Z'),
 area('pavilion','Pavilion','Central gathering space.','M 982 239 L 1118 214 L 1151 281 L 1135 315 L 1000 321 Z',original+'/about-the-property',local+'pavilion-example.webp','Mill Creek campground view'),
 area('campfire','Campfire area','Central campfire shown on the property map.','M 821 268 H 866 V 330 H 821 Z',original+'/about-the-property',local+'campfire-example.webp','Campfire at Mill Creek'),
 area('office','Office / camp host','Check in and ask about on-site supplies.','M 1190 178 L 1278 100 L 1325 139 L 1279 206 L 1241 204 Z',original+'/contact',local+'utv-rental-fleet.webp','Mill Creek rental vehicles'),
 area('fuel','91-octane fuel','Fuel is available on the property.','M 1301 177 H 1360 V 245 H 1301 Z'),
 area('gas','Gas / propane','Propane is available on-site.','M 1149 215 H 1192 V 275 H 1149 Z'),
 area('rentals','UTV rentals','Explore rental and guided ride options. Lodging dates do not check vehicle availability.','M 1275 270 L 1368 262 L 1408 211 L 1440 213 L 1465 300 L 1432 326 L 1375 333 L 1280 352 Z',original+'/utv-rentals',local+'utv-rental-fleet.webp','Mill Creek rental vehicles'),
 area('parking-west','Day parking (west)','Day parking area; not an overnight campsite.','M 927 441 L 1167 393 L 1191 486 L 949 526 Z'),
 area('parking-east','Day parking (east)','Day parking area; not an overnight campsite.','M 1257 379 L 1441 347 L 1456 430 L 1261 475 Z')
]);
export const regions=Object.freeze([...unitRegions,...areaRegions]);
// Require one exact boolean for every named accommodation and the requested dates.
export function completeMapAvailability(result,start,end){
 if(!result||result.start!==start||result.end!==end||!result.units||typeof result.units!=='object'||Array.isArray(result.units))return null;
 const keys=Object.keys(result.units);
 if(keys.length!==unitRegions.length||!unitRegions.every(u=>Object.hasOwn(result.units,u.key)&&typeof result.units[u.key]==='boolean'))return null;
 return Object.fromEntries(unitRegions.map(u=>[u.key,result.units[u.key]]));
}
export const regionStatus=(region,availability)=>region.kind==='area'?'facility':typeof availability?.[region.key]==='boolean'?(availability[region.key]?'available':'unavailable'):'unknown';
export function regionLink(key,start,end){const p=new URLSearchParams({unit:key});if(start&&end){p.set('start',start);p.set('end',end);}return '/?'+p+'#stay';}
export function spotLink(key,start,end) {
  const p=new URLSearchParams({unit:key});
  if(start&&end){p.set('start',start);p.set('end',end);}
  return '/spot.html?'+p;
}
