import {chromium} from "@playwright/test";
import {mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {escapeHtml} from "./public-records.mjs";

// Runs only at build time. No remote images, scripts, fonts or privileged reads.
export async function renderCards(root,cards){
 if(!cards.length)return;
 const browser=await chromium.launch({channel:process.env.COMMON_E2E_CHROME_CHANNEL||"chrome"});
 try{
 const page=await browser.newPage();
 await page.route("**/*",r=>r.abort());
 for(const {path,title,status,number,source} of cards){
  if(!/^\/(?:town-commons|civic)\/[\w/-]+\/$/.test(path))throw Error("Invalid public card path");
  const folder=resolve(root,"."+path);
  await mkdir(folder,{recursive:true});
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
  body{margin:0;color:#142033;background:#f4f6f9;font:700 32px Arial;padding:56px;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;height:100vh;overflow-wrap:anywhere}
  header{color:#214bcc}h1{font-size:66px;letter-spacing:-2px;line-height:1.04;margin:20px 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  footer{font-size:25px;color:#394962}strong{background:#142033;color:white;padding:18px 24px;border-radius:20px}
  </style><header>● common. &nbsp; / &nbsp; ${escapeHtml(status)}</header>
  <h1>${escapeHtml(title)}</h1><strong>${escapeHtml(number)}</strong>
  <footer>${escapeHtml(source)}<br>ourcommon.co${escapeHtml(path)}</footer>`);
  for(const [width,height,file] of [[1200,630,"og.png"],[1080,1080,"square.png"]]){
   await page.setViewportSize({width,height});
   await page.screenshot({path:resolve(folder,file)});
  }
 }
 }finally{await browser.close()}
}
