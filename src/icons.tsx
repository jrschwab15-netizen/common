const P:Record<string,string>={
home:'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z',
thread:'M4 6h16M4 12h10M4 18h13',
plus:'M12 5v14M5 12h14',
chart:'M4 20V10M10 20V4M16 20v-7M22 20H2',
user:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
search:'M11 18a7 7 0 110-14 7 7 0 010 14zM20 20l-3.5-3.5',
cal:'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
doc:'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
clock:'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
cash:'M2 6h20v12H2zM12 15a3 3 0 100-6 3 3 0 000 6z',
shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
reply:'M9 14l-5-5 5-5M4 9h10a6 6 0 016 6v5',
flag:'M5 21V4h11l-2 4 2 4H5',
pin:'M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
camera:'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
right:'M9 6l6 6-6 6',
};
export function Icon({name,size=20}:{name:keyof typeof P|string;size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]}/></svg>;
}
