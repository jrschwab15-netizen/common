export function mountReportWalkthrough(section:HTMLElement){
 const base=import.meta.env.BASE_URL;
 section.innerHTML=`<div class="wrap animated-report-layout"><div><div class="label">FROM NOTICING TO A PUBLIC RECORD</div><h2 class="serif">A few taps.<br/>A shared starting point.</h2><p>Watch one report from opening Common through location, photo, an optional note, and submission.</p><p><strong>Your reporting area</strong><br/>Report where the issue is, even when you are away from home. Search a town to see its public record, or use your device location and adjust the pin.</p><p>Public streets, parks, airports, stations, and other shared places. Availability and agency participation vary by community.</p><small>Illustrative walkthrough. No report is submitted by this animation.</small></div><div class="animated-phone"><div class="phone-speaker"></div><div class="animation-screen"></div><div class="animation-caption"></div></div></div>`;
 const screen=section.querySelector<HTMLElement>('.animation-screen')!,caption=section.querySelector<HTMLElement>('.animation-caption')!;
 const brand=`<div class="animation-brand"><img src="${base}brand/common-mark.png" alt=""/>common.</div>`;
 const steps=['Open Common','Quick Report','1. Location','2. Details','3. Review','Submitted'];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let step=reduced?2:0;
 const progress=(active:number)=>`<div class="animation-progress">${['Location','Details','Review'].map((s,i)=>`<span class="${i===active?'current':''}">${i+1}. ${s}</span>`).join('')}</div>`;
 const button=(text:string)=>`<div class="animation-tap">${text}<span class="animation-cursor" aria-hidden="true">↖</span></div>`;
 const draw=()=>{const frames=[
 `<div class="phone-home"><div class="phone-time">9:41</div><p>Monday, November 15</p><div class="app-icon animation-tap"><img src="${base}brand/common-mark.png" alt="Open Common app"/><span>Common</span><span class="animation-cursor" aria-hidden="true">↖</span></div><small>Open Common on your device</small></div>`,
 `${brand}<small>PUBLIC SPACES. PUBLIC RECORD.</small><h3>Notice something?</h3><p>A public issue deserves a shared record.</p><img class="animation-map" src="${base}brand/boston-location-example.webp" alt="Example Boston map"/>${button('Quick Report →')}`,
 `${brand}${progress(0)}<h3>Where’s the issue?</h3><p>Use your location, then move the pin to the problem.</p><img class="animation-map" src="${base}brand/boston-location-example.webp" alt="Boston map with a Common location pin"/>${button('Continue to photo →')}`,
 `${brand}${progress(1)}<h3>Add a photo and category</h3><p>A public note is optional.</p><img class="animation-trash" src="${base}photos/boston-haymarket-trash.webp" alt="Real historical rubbish photograph at Boston Haymarket"/><p class="animation-check">✓ Photo added</p>${button('Review report')}`,
 `${brand}${progress(2)}<h3>Review your report</h3><img class="animation-review-photo" src="${base}photos/boston-haymarket-trash.webp" alt="Boston example report photo"/><p>✓ Location added<br/>✓ Photo added<br/>✓ Optional note included</p>${button('Publish report')}`,
 `${brand}<div class="animation-success">✓</div><h3>Thanks for looking out for your community.</h3><p>You helped bring a local issue to light.</p><p class="animation-check">Your report and photo appear on the public map.</p>${button('Track my report')}`
 ];const previous=screen.querySelector<HTMLElement>('.animation-frame');const frame=document.createElement('div');frame.className='animation-frame';frame.innerHTML=frames[step];screen.append(frame);caption.textContent=steps[step];
 if(!reduced){frame.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:380,easing:'cubic-bezier(.22,1,.36,1)'});if(previous){const exit=previous.animate([{opacity:1},{opacity:0,transform:'translateY(-8px)'}],{duration:260,easing:'ease-out',fill:'forwards'});exit.onfinish=()=>previous.remove();}}else previous?.remove();};
 const timer=setInterval(()=>{if(!reduced&&document.visibilityState==='visible'){step=(step+1)%steps.length;draw();}},2100);draw();return()=>clearInterval(timer);
}
