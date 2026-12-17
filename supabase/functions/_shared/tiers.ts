export function entitlement(tier:string,plus:boolean,pro:boolean){
 return tier==="pro"&&pro?"pro":tier==="plus"&&plus?"plus":null;
}
export function exportCell(text:string){
 return '"'+(/^[\s]*[=+@-]/.test(text)?"'":"")+text.replaceAll('"','""')+'"';
}