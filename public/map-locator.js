import {mapArtwork,unitLocator} from './map-data.js';
const ns='http://www.w3.org/2000/svg';
const el=(name,attrs={})=>{
 const element=document.createElementNS(ns,name);
 for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
 return element;
};
export function createUnitLocator(region){
 const locator=unitLocator(region);
 if(!locator)return null;
 const svg=el('svg',{viewBox:locator.viewBox,role:'img','aria-label':region.label+' highlighted on the original campground map',class:'unit-location'});
 const image=el('image',{href:mapArtwork,x:'0',y:'0',width:'1536',height:'768'});
 const outline=el('path',{d:locator.shape,class:'unit-location-outline'});
 svg.append(image,outline);
 return svg;
}
