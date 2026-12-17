import lighthouse from '../output/quality/node_modules/lighthouse/core/index.js';
import {chromium} from "@playwright/test";
import {preview,build} from 'vite';
import {writeFile,readFile} from "node:fs/promises";
import {parse} from "./ingest-meetings/adapters.mjs";
process.env.VITE_SUPABASE_URL="http://127.0.0.1:4298";
const fixture=JSON.parse(await readFile('tests/fixtures/capital.json','utf8'));
const places=JSON.parse(await readFile('data/municipality-pages.json','utf8'));
const names=(await readFile('docs/redesign/inside-95-towns.csv','utf8')).trim().split(/\r?\n/).slice(1).map(x=>x.split(',')[0]);
const towns=places.filter(p=>names.includes(p.name));
if(towns.length!==41)throw Error("Missing towns");
await build({logLevel:"error",build:{outDir:'output/quality/site'}});
const server=await preview({build:{outDir:"output/quality/site"},preview:{host:"127.0.0.1",port:4298,strictPort:true},
 plugins:[{name:"fixture",configurePreviewServer(server){server.middlewares.use((req,res,next)=>{
 const u=new URL(req.url,"http://127.0.0.1");
 if(!u.pathname.startsWith("/rest/"))return next();
 const slug=u.searchParams.get("slug")?.slice(3);
 const place=towns.find(x=>x.slug===slug);
 res.setHeader("Content-Type","application/json");
 res.end(JSON.stringify(u.pathname.endsWith("/municipalities")?{...place,id:slug,coverage:{},boundary:null}:u.pathname.endsWith("/civic_items")?[{...fixture,id:"test",civic_responses:[],civic_events:[]}]:[]));
})}}]});
const browser=await chromium.launch({channel:"chrome",args:["--remote-debugging-port=9383","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
try{
 const text=await readFile("scripts/ingest-meetings/example.html","utf8");
 const start=Date.now();let meetings=0;
 for(const town of towns)for(let i=0;i<24;i++)meetings+=parse({url:"https://example.invalid/",text},"civicplus_agendacenter",new Date("2026-12-01")).length;
 const times=[],queue=towns.slice();
 await Promise.all(Array.from({length:4},async()=>{
 const page=await browser.newPage();
 while(queue.length){
 const town=queue.shift(),t=Date.now();
 await page.goto("http://127.0.0.1:4298/#/town-commons/"+town.slug);
 await page.getByRole("heading",{name:town.name,exact:true}).first().waitFor({timeout:8000});
 times.push(Date.now()-t);
 }
 await page.close();
 }));
 console.log(JSON.stringify({meetings,towns:times.length,total_ms:Date.now()-start,p95:times.sort((a,b)=>a-b)[38]}));
 for(const path of ["town-commons/cambridge-ma-49","civic/threads/example","how-we-work"]){
 const result=await lighthouse("http://127.0.0.1:4298/#/"+path,{port:9383,output:'json',logLevel:'error',onlyCategories:['performance','accessibility','best-practices','seo']});
 const lhr=result.lhr;
 console.log(path,lhr.finalDisplayedUrl,JSON.stringify(Object.fromEntries(Object.entries(lhr.categories).map(([k,v])=>[k,v.score]))),lhr.runtimeError?.message);
 await writeFile("output/quality/"+path.replaceAll("/","-")+".json",JSON.stringify(lhr));
 }
}finally{await browser.close();server.httpServer.close()}
