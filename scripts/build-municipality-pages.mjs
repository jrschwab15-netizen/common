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
await Promise.all(municipalities.map(async ({name,slug})=>{
  const title=escapeHtml(name)+" | Common";
  const path="/town-commons/"+slug+"/";
  const canonical=publicOrigin+path;
  const description="See reported public infrastructure issues, the Streets score, and public works spending in "+escapeHtml(name)+", Massachusetts.";
  const directory=resolve(outDir,"town-commons",slug);
  await mkdir(directory,{recursive:true});
  await writeFile(resolve(directory,"index.html"),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<link rel="canonical" href="${canonical}"><meta property="og:title" content="${title}">
<meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}">
<meta property="og:image" content="${publicOrigin}/brand/common-mark.png">
${styles}</head><body><main class="page narrow"><a class="wordmark" href="/">common.</a>
<h1>${escapeHtml(name)}, Massachusetts</h1><p>${description}</p>
<p>Reporting coverage varies by location. Common documents conditions people observe in public spaces.</p>
<a class="button" href="/#/town-commons/${slug}">Open Town Commons</a></main></body></html>`);
}));
await writeFile(resolve(outDir,"sitemap.xml"),
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
  municipalities.map(({slug})=>'<url><loc>'+publicOrigin+'/town-commons/'+slug+'/</loc></url>').join("")+'</urlset>');

await mkdir(resolve(outDir,"bot"),{ recursive:true });
await writeFile(resolve(outDir,"bot/index.html"),builtHome.replace("<head>",'<head><script>location.replace("/#/bot")</script>'));
