import {useEffect,useRef} from "react";
import {createPortal} from "react-dom";

const modalStack=[];
let savedOverflow=null;
export default function SocialModal({children,onClose,busy=false,story=false,fullscreen=false,label="Crea contenuto"}){
 const root=useRef(null),close=useRef(onClose),locked=useRef(busy);
 close.current=onClose;locked.current=busy;
 useEffect(()=>{
  const previous=document.activeElement,body=document.body;
  const node=root.current;
  if(!modalStack.length){savedOverflow=[body.style.overflow,document.documentElement.style.overflow];body.style.overflow="hidden";document.documentElement.style.overflow="hidden"}
  modalStack.push(node);
  body.classList.add("os-modal-open");
  const frame=requestAnimationFrame(()=>root.current?.focus({preventScroll:true}));
  function key(e){
   if(modalStack.at(-1)!==node)return;
   if(e.key==="Escape"&&!locked.current){e.preventDefault();e.stopImmediatePropagation();close.current?.()}
   if(e.key==="Tab"){
    const list=[...root.current.querySelectorAll('button:not([disabled]), input:not([disabled]):not([hidden]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]')].filter(el=>el.getClientRects().length);
    if(!list.length){e.preventDefault();return}
    const first=list[0],last=list[list.length-1];
    if(e.shiftKey&&(document.activeElement===first||document.activeElement===root.current)){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===root.current)){e.preventDefault();first.focus()}
   }
  }
  document.addEventListener("keydown",key);
  const viewport=window.visualViewport;
  function fit(){if(!root.current||!viewport)return;root.current.style.setProperty("--os-view-height",viewport.height+"px");root.current.style.setProperty("--os-view-top",viewport.offsetTop+"px")}
  fit();viewport?.addEventListener("resize",fit);viewport?.addEventListener("scroll",fit);
  return()=>{cancelAnimationFrame(frame);document.removeEventListener("keydown",key);viewport?.removeEventListener("resize",fit);viewport?.removeEventListener("scroll",fit);const i=modalStack.indexOf(node);const wasTop=i===modalStack.length-1;if(i>=0)modalStack.splice(i,1);if(!modalStack.length){body.style.overflow=savedOverflow?.[0]||"";document.documentElement.style.overflow=savedOverflow?.[1]||"";savedOverflow=null;body.classList.remove("os-modal-open")}if(wasTop&&previous?.isConnected)previous.focus?.({preventScroll:true})};
 },[]);
 return createPortal(<div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className="orchidea-native-shell os-feed os-portal-host" onClick={e=>e.stopPropagation()}><div className={fullscreen?"os-fullscreen-overlay":story?"os-story-overlay":"os-sheet-overlay"} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose?.()}}>{children}</div></div>,document.body)
}

export function PhotoPicker({inputRef,file,onChange,busy=false,label="Aggiungi foto",accept="image/*"}){
 return <div className="os-photo-picker">
 <input ref={inputRef} type="file" accept={accept} hidden disabled={busy} onChange={e=>{const selected=e.target.files?.[0];if(selected)onChange(selected);e.target.value=""}}/>
 <button className="os-photo-select" type="button" disabled={busy} onClick={()=>inputRef.current?.click()}><span className="os-photo-select-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg></span><span className="os-photo-select-copy"><strong>{file?(file.type?.startsWith("video/")?"Cambia video":"Cambia foto"):label}</strong><small>{file?"Seleziona un'altra immagine":"Scegli dalla galleria"}</small></span><span className="os-photo-plus">＋</span></button></div>
}
