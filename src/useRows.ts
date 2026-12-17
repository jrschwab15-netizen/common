import {useEffect,useState} from "react";
import {supabase} from "./lib";
export function useRows<T>(table:string,key:string,value:string,select="*"){
 const [state,set]=useState<{signature:string;rows:T[];error:boolean}>();
 const signature=JSON.stringify([table,key,value,select]);
 useEffect(()=>{const abort=new AbortController();
 const q=supabase.from(table).select(select);
 void (value?q.eq(key,value):q).abortSignal(abort.signal).then(({data,error})=>{if(!abort.signal.aborted)set({signature,rows:(data??[]) as T[],error:!!error})});
 return ()=>abort.abort()},[signature,table,key,value,select]);
 return state?.signature===signature?state:undefined;
}
