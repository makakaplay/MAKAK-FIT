import { useLayoutEffect,useSyncExternalStore,type RefObject } from 'react';

const query='(prefers-reduced-motion: reduce)';
const readReduced=()=>typeof matchMedia==='function'&&matchMedia(query).matches;
function subscribeReduced(listener:()=>void){
  if(typeof matchMedia!=='function')return ()=>undefined;
  const media=matchMedia(query);
  media.addEventListener('change',listener);
  return ()=>media.removeEventListener('change',listener);
}
export function useMotionAllowed(enabled:boolean){
  const reduced=useSyncExternalStore(subscribeReduced,readReduced,()=>false);
  return enabled&&!reduced;
}
// A route animation never remounts the live editor or retains a screenshot of
// the previous screen. The content is interactive immediately; no navigation delay.
export function useRouteMotion(ref:RefObject<HTMLDivElement|null>,route:string,enabled:boolean,subtle:boolean,active:boolean){
  const allowed=useMotionAllowed(enabled);
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!node||!active||!allowed||typeof node.animate!=='function')return;
    const animation=node.animate(
      [{opacity:subtle ? .96 : .86,transform:'translateY('+(subtle?0:5)+'px)'},{opacity:1,transform:'none'}],
      {duration:subtle?120:200,easing:'cubic-bezier(.2,.7,.25,1)',fill:'none'}
    );
    return ()=>animation.cancel();
  },[ref,route,allowed,subtle,active]);
}
export function restFraction(total:number,endsAt:number|undefined,remaining:number|undefined,now:number){
  if(!Number.isFinite(total)||total<=0)return 0;
  const seconds=endsAt===undefined?(remaining??0):(endsAt-now)/1000;
  return Number.isFinite(seconds)?Math.min(1,Math.max(0,seconds/total)):0;
}
