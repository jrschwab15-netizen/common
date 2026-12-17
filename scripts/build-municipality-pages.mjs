import {renderCards} from "./render-share.mjs";
import {content,describe} from "./public-records.mjs";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";

const outDir=resolve(process.argv[2]??"dist");
const municipalities=JSON.parse(await readFile(new URL("../data/municipality-pages.json",import.meta.url),"utf8"));

const publicOrigin = "https://ourcommon.co";
const escapeHtml = (value) => value.replace(/[&<>"']/g, character => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
})[character]);

const builtHome=await readFile(resolve(outDir,"index.html"),"utf8");
const styles=builtHome.match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)?.join("")??"";
const records=[];
for(const row of await content()){
 const page=describe(row);
 if(!page || !municipalities.some(m=>m.slug===row.municipalities.slug))continue;
 records.push({...page,town:row.municipalities.slug});
 const directory=resolve(outDir,"."+page.path);
 await mkdir(directory,{recursive:true});
 await writeFile(resolve(directory,"index.html"),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${page.title} | Common</title><meta name="description" content="${page.description}">
<meta property="og:title" content="${page.title}"><meta property="og:description" content="${page.description}">
<meta property="og:image" content="${publicOrigin}${page.path}og.png"><meta property="og:url" content="${publicOrigin}${page.path}">
<link rel="canonical" href="${publicOrigin}${page.path}"><script type="application/ld+json">${page.json}</script>
${styles}</head><body><main class="page narrow"><h1>${page.title}</h1>${page.html}
<a href="/#${page.path.slice(0,-1)}">Open in Common</a></main></body></html>`);
}
const cards=records.map(r=>({...r.card,path:r.path}));
for(const {slug,name} of municipalities){
 const pages=records.filter(r=>r.town===slug);
 if(pages.length)cards.push({title:name,path:"/town-commons/"+slug+"/",source:"Common · Town records",status:"Town overview",number:pages.length+" published records"});
}
await renderCards(outDir,cards);
await Promise.all(municipalities.map(async ({name,slug})=>{
  const title=escapeHtml(name)+" | Common";
  const path="/town-commons/"+slug+"/";
  const canonical=publicOrigin+path;
  const description="Explore public meetings, civic threads, street reports and town finances in "+escapeHtml(name)+", Massachusetts.";
  const directory=resolve(outDir,"town-commons",slug);
  await mkdir(directory,{recursive:true});
  await writeFile(resolve(directory,"index.html"),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<link rel="canonical" href="${canonical}"><meta property="og:title" content="${title}">
<meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}">
<meta property="og:image" content="${records.some(r=>r.town===slug)?canonical+"og.png":publicOrigin+"/brand/common-mark.png"}">
${styles}</head><body><main class="page narrow"><a class="wordmark" href="/">common.</a>
<h1>${escapeHtml(name)}, Massachusetts</h1><p>${description}</p>
${records.filter(r=>r.town===slug).map(r=>'<article><h2><a href="'+r.path+'">'+r.title+'</a></h2><p>'+r.description+'</p></article>').join("")}
<p>Reporting coverage varies by location. Common documents conditions people observe in public spaces.</p>
<a class="button" href="/#/town-commons/${slug}">Open town page</a></main></body></html>`);
}));
await writeFile(resolve(outDir,"sitemap.xml"),
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
  municipalities.map(({slug})=>'<url><loc>'+publicOrigin+'/town-commons/'+slug+'/</loc></url>').join("")+records.map(r=>'<url><loc>'+publicOrigin+r.path+'</loc></url>').join("")+'</urlset>');

await mkdir(resolve(outDir,"bot"),{ recursive:true });
await writeFile(resolve(outDir,"bot/index.html"),builtHome.replace("<head>",'<head><script>location.replace("/#/bot")</script>'));
