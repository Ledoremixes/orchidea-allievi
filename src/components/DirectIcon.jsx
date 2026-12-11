import {useId} from "react";
export function DirectBadge({count,small=false}){
 if(!(count>0))return null;
 return <span className={"os-direct-badge"+(small?" os-direct-badge-small":"")} aria-hidden="true">{count>9?"9+":count}</span>
}
export default function DirectIcon(){
 const gradient="direct-"+useId().replace(/:/g,"");
 return <svg className="os-direct-plane" viewBox="0 0 32 32" fill="none" aria-hidden="true">
 <defs><linearGradient id={gradient} x1="5" y1="27" x2="28" y2="4" gradientUnits="userSpaceOnUse"><stop stopColor="#F4C65F"/><stop offset=".38" stopColor="#FF538F"/><stop offset=".68" stopColor="#E02ABE"/><stop offset="1" stopColor="#982EF1"/></linearGradient></defs>
 <g stroke={"url(#"+gradient+")"} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M27.8 4.3 4.2 12.5c-1.3.5-1.4 1.6-.2 2.2l9.1 4.5 4.5 9.1c.6 1.2 1.7 1.1 2.2-.2l8.4-22.8c.3-.9-.4-1.4-1.3-1Z"/><path d="m13.1 19.2 13.3-13.3"/></g></svg>
}
