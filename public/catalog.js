export const units=Object.freeze([
 ...Array.from({length:14},(_,i)=>({key:'rv-'+(i+1),label:'RV '+(i+1),kind:'rv',type:i<5?'Water & electric':'Full hookup',detail:i<5?'20/30/50 amp · water':'20/30/50 amp · water · sewer'})),
 ...'ABCDEF'.split('').map((letter,i)=>({key:'cabin-'+letter.toLowerCase(),label:'Cabin '+letter,kind:'cabin',type:i<2?'Bunk':i<4?'Rustic':'Deluxe',detail:i<2?'Sleeps 4 · Four Twin XL bunks':i<4?'Sleeps 5 · Twin XL/Full XL bunk and futon':'Deluxe cabin · Confirm exact bed layout and guests'}))
]);
export const tours=Object.freeze([
 {name:'Blue Loop',duration:'Scenic loop',summary:'A shorter scenic Ozark trail ride.'},
 {name:'Frog Bayou Falls',duration:'3 hours',summary:'A guided ride through the Ozark countryside.'},
 {name:'60 Foot Falls',duration:'5 hours',summary:'A longer outing to explore the falls.'},
 {name:'Loop to Oark',duration:'6–7 hours',summary:'A full-day guided trail experience.'},
 {name:'Bigfoot Tracks & Ozark Heritage',duration:'7–12 hours',summary:'An extended heritage and off-road adventure.'}
]);
export function validateDates(start,end){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
 const a=new Date(start+'T00:00:00Z'),b=new Date(end+'T00:00:00Z');
 return Number.isFinite(+a)&&Number.isFinite(+b)&&a.toISOString().slice(0,10)===start&&b.toISOString().slice(0,10)===end&&b>a&&b-a<=366*86400000;
}
