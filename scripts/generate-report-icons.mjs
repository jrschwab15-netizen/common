import {taxonomy} from "../supabase/functions/_shared/report-taxonomy.ts";
import {mkdirSync,writeFileSync} from "node:fs";
const captions = [
  '<path d="M16 15h16l-2 21H18z"/><path d="M14 15h20M20 15v-4h8v4m-6 4v12m4-12v12"/>',
  '<path d="M16 36l5-24h6l5 24z"/><path d="M24 16v4m0 4v4m0 4v2"/>',
  '<path d="M12 33h24V17h-9L12 28z"/><path d="M17 30l12-9h3"/>',
  '<path d="M12 29h24v6H12zm4 6v4m16-4v4m-17-10V18h18v11"/>',
  '<rect x="18" y="9" width="12" height="25" rx="4"/><circle cx="24" cy="15" r="2"/><circle cx="24" cy="22" r="2"/><circle cx="24" cy="29" r="2"/><path d="M24 34v6"/>',
  '<path d="M16 39V15q0-7 7-7h8v5h-8q-3 0-3 3v23m8-20 4 4m2-7 5 1"/>',
  '<path d="M24 10v28M12 17l24 14M12 31l24-14m-13-3-4-3m6 23 4 4M15 19v-6m18 16v6m-18-6v6m18-16v-6"/>',
  '<path d="M24 10l9 12h-4l7 10H12l7-10h-4zM24 32v7"/>',
  '<path d="M24 10c5 9 11 14 11 20a11 11 0 0 1-22 0c0-6 6-11 11-20zM19 29q0 5 5 6"/>',
  '<rect x="16" y="17" width="15" height="21" rx="3"/><path d="M19 17v-6h9v6m2-4 5-2m1-2 4-2m-4 8 4 1m-23 11h13"/>',
  '<circle cx="15" cy="30" r="7"/><circle cx="34" cy="30" r="7"/><path d="M15 30l7-13 7 13H15m14 0 5-13-2-5h5M19 17h6"/>',
  '<path d="M12 37V19l12-9 12 9v18zM20 37V25h8v12m-12-14h2m12 0h2"/>',
];
const specific = {
  litter:'<path d="M13 32l5-11 4 1 3 12zM30 35l-1-12 7-3 1 13zM23 16l4-5 5 5-5 4z"/>',
  overflowing_public_bin:'<path d="M15 21h20l-3 17H18zm2-2 2-8 6 5 6-5 3 8M11 16l-2-3m29 6 4-4M21 26v7m7-7v7"/>',
  illegal_dumping:'<path d="M9 36l5-13 5 1 5 12zm13 0 5-18 7 2 5 16zm-8-13 2-6 3 7m8-5 3-6 4 8"/>',
  broken_glass:'<path d="M17 13h6v10l4 5-7 1 1 9h-8V27l4-5zm14 12 7 1-7 10zm-5 10 5 3-8 2z"/>',
  pothole:'<path d="M12 29l8-5 6 2 6-2 6 6-6 7-10-2-5 1zM19 18l3-6m6 8 2-6"/>',
  broken_bench:'<path d="M11 28h11l3-3 3 3h9v6H11zm3 6v5m20-5v5m-19-11V16h10l-3 6 7-3 5 1v8"/>',
  blocked_storm_drain:'<rect x="11" y="24" width="26" height="12" rx="2"/><path d="M16 28v5m5-5v5m5-5v5m5-5v5m-17-13 5-6 3 6 4-9 6 9"/>',
};
const accents=[
  '<path d="M8 11l3 3m0-6-3 3m28 26 4 2"/>','<path d="M7 26l4 2m26-16 4-3m-2 7 3-1"/>',
  '<path d="M8 17l4-2m27 16 3 4m-4-1 4-3"/>','<path d="M8 33l4-1m26-18 4 2"/>',
  '<path d="M7 21l3-3m1 3-3-3m31 16 3-1"/>','<path d="M8 29h4m27-9h3m-1-2v4"/>',
  '<path d="M7 15l4-3m26 20 4 3"/>','<path d="M9 11v4m-2-2h4m27 24h4"/>',
];
mkdirSync("public/report-icons",{recursive:true});
for(const [index,parent] of taxonomy.entries()){
  for(const [sub,item] of [parent,...parent.types].entries()){
    const art=specific[item.id]??captions[index]+(sub?accents[sub-1]:"");
    writeFileSync("public/report-icons/"+item.id+".svg",
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="2" y="2" width="44" height="44" rx="13" fill="'+parent.color+'"/><g fill="none" stroke="#20364a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'+art+'</g></svg>\n');
  }
}
