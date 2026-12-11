import {useEffect,useState} from "react";
import {cachedMedia,mediaUrl} from "./socialMediaCache.js";
export function useSocialMedia(bucket,path){
 const [state,setState]=useState(()=>({path,url:cachedMedia(bucket,path)?.url||"",failed:false}));
 const cached=cachedMedia(bucket,path);
 useEffect(()=>{let active=true;if(!path)return;const current=cachedMedia(bucket,path);if(current){setState({path,url:current.url,failed:false});return}mediaUrl(bucket,path).then(url=>{if(active)setState({path,url,failed:!url})});return()=>{active=false}},[bucket,path]);
 return {url:cached?.url||(state.path===path?state.url:""),failed:state.path===path&&state.failed,dimensions:cached?.width?{width:cached.width,height:cached.height}:null};
}
