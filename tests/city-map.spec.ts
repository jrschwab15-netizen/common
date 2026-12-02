import {test,expect} from '@playwright/test';

test('homepage opens regional rankings and cities can be compared by three measures',async({page})=>{
 await page.route('**/rest/v1/rpc/town_activity_rankings?*', route => {
  expect(route.request().postDataJSON()).toEqual({ p_state: 'MA' });
  return route.fulfill({ json: [
  { name: 'Cambridge', slug: 'cambridge-test', reports: 5, verified_fixed: 4 },
  { name: 'Boston', slug: 'boston-test', reports: 10, verified_fixed: 2 },
  { name: 'Lexington', slug: 'lexington-test', reports: 0, verified_fixed: 0 },
  ] });
 });
 await page.route('**/rest/v1/rpc/public_index_condition_rankings', route => route.fulfill({ json: [{ slug: 'newark-nj-3401351000' }] }));
 await page.route('**/rest/v1/rpc/reviewed_report_participation', route => route.fulfill({ json: [{ slug: 'newark-nj-3401351000' }] }));
 await page.route('**/rest/v1/rpc/town_commons_city_summaries',route=>route.fulfill({json:[
  {name:'Cambridge',slug:'cambridge-test',point:null,reports:5,verified_fixed:4},
  {name:'Boston',slug:'boston-test',point:null,reports:10,verified_fixed:2},
 ]}));
 await page.route('**/rest/v1/issues?*',route=>route.fulfill({json:[
  {id:'1',public_id:'1',town:{slug:'cambridge-test'},category:'Litter / public bins',maintenance_status:'open'},
  {id:'2',public_id:'2',town:{slug:'boston-test'},category:'Illegal dumping',maintenance_status:'verified_fixed'},
 ]}));
 await page.goto('/');
 await page.getByRole('link',{name:/Explore public reports/}).click();
 await expect(page).toHaveURL(/#\/town-commons$/);
 const rankings=page.getByRole('region',{name:'City statistics'});
 await expect(rankings.getByRole('rowheader').first()).toHaveText('Cambridge');
 await expect(rankings.getByRole('link',{name:'Cambridge'})).toHaveAttribute('href','#/town-commons/cambridge-test');
 await expect(rankings.getByRole('row').filter({hasText:'Cambridge'})).toContainText('80%');
 const index = page.getByRole('region', { name: 'Common Index' });
 await expect(index.getByText(/participation in Massachusetts/)).toBeVisible();
 const reports = index.getByRole('tabpanel', { name: 'Reported activity' });
 await expect(reports.getByRole('listitem').filter({hasText:'Cambridge'})).toContainText('5 published');
 await expect(reports.getByRole('listitem').first()).toContainText('Boston');
 await reports.getByRole('searchbox', { name: 'Find a town' }).fill('Lexington');
 await expect(reports.getByRole('listitem')).toContainText('0 published');
 await reports.getByRole('searchbox', { name: 'Find a town' }).clear();
 await reports.getByRole('combobox', { name: 'Rank by' }).selectOption('rate');
 await expect(reports.getByRole('listitem').first()).toContainText('#1 Cambridge');
 await index.getByRole('tab',{name:'Reported activity'}).focus();
 await page.keyboard.press('ArrowRight');
 await expect(index.getByRole('tab',{name:'Condition',selected:true})).toBeFocused();
 await expect(index.getByRole('status')).toContainText('Not enough verified observations');
 await page.setViewportSize({width:320,height:720});
 await index.getByRole('tab',{name:'Condition'}).focus();
 await page.keyboard.press('ArrowRight');
 await expect(index.getByRole('tab',{name:'Participation',selected:true})).toBeFocused();
 await expect(index.getByRole('tabpanel',{name:'Participation'})).toBeVisible();
 expect(await index.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await expect(index.getByRole('status')).toContainText('Participation rankings are unavailable');
 await expect(index.getByRole('link', { name: 'Read the methodology' })).toHaveAttribute('href', '#/methodology');
 await rankings.getByRole('combobox',{name:'Rank by'}).selectOption('reports');
 await expect(rankings.getByRole('rowheader').first()).toHaveText('Boston');
 await rankings.getByRole('combobox',{name:'Rank by'}).selectOption('litter');
 await expect(rankings.getByRole('rowheader').first()).toHaveText('Boston');
 await expect(rankings.getByRole('row').filter({hasText:'Cambridge'}).getByRole('cell').last()).toHaveText('1');
});

test('city map shows published locations, synchronized filters, and concentrations',async({page},info)=>{
 await page.addInitScript(()=>{
  class Bounds {south=90;north=-90;west=180;east=-180;extend(p:{lat:number;lng:number}){this.south=Math.min(this.south,p.lat);this.north=Math.max(this.north,p.lat);this.west=Math.min(this.west,p.lng);this.east=Math.max(this.east,p.lng);return this;}contains(p:{lat:number;lng:number}){return p.lat>=this.south&&p.lat<=this.north&&p.lng>=this.west&&p.lng<=this.east;}isEmpty(){return this.south===90;}}
  class MapMock {bounds=new Bounds();pane:HTMLElement;listeners=new Map<string,()=>void>();data={addGeoJson(){},setStyle(){}};constructor(element:HTMLElement){this.pane=document.createElement('div');element.append(this.pane);}fitBounds(b:Bounds){this.bounds=b;this.listeners.get('idle')?.();}getBounds(){return this.bounds;}panTo(p:{lat:number;lng:number}){this.bounds=new Bounds().extend({lat:p.lat-.003,lng:p.lng-.003}).extend({lat:p.lat+.003,lng:p.lng+.003});this.listeners.get('idle')?.();}setZoom(){}addListener(n:string,f:()=>void){this.listeners.set(n,f);return{remove:()=>this.listeners.delete(n)};}}
  class Overlay{map:MapMock|null=null;onAdd=()=>{};draw=()=>{};onRemove=()=>{};setMap(m:MapMock|null){this.map=m;if(m){this.onAdd();this.draw();}else this.onRemove();}getPanes(){return{overlayMouseTarget:this.map!.pane};}getProjection(){return{fromLatLngToDivPixel:()=>({x:150,y:280})};}}
  class LatLng{constructor(public lat:number,public lng:number){}}
  class Circle{setMap(){}}
  Object.assign(window,{google:{maps:{Map:MapMock,LatLngBounds:Bounds,OverlayView:Overlay,LatLng,Circle,importLibrary:async()=>({})}}});
 });
 const point=(lng:number,lat:number)=>({type:'Point',coordinates:[lng,lat]});
 const rows=[
 {id:'1',public_id:'case-1',title:'Broken sidewalk',category:'Sidewalk obstruction',public_point:point(-71.11,42.37),maintenance_status:'open',public_details:true,public_note:'Raised concrete at the crosswalk.'},
 {id:'2',public_id:'case-2',title:'Public bin overflowing',category:'Litter / public bins',public_point:point(-71.11001,42.37001),maintenance_status:'open'},
 {id:'3',public_id:'case-3',title:'Road repaired',category:'Pothole / road damage',public_point:point(-71.12,42.38),maintenance_status:'verified_fixed'},
 {id:'4',public_id:'case-4',title:'Location withheld',category:'Sidewalk obstruction',public_point:null,maintenance_status:'open'}
 ].map(i=>({...i,public_location:'Reviewed public location',first_reported_at:'2026-11-01T00:00:00Z',verified_fixed_at:null,agency_status:'none'}));
 await page.route('**/rest/v1/municipalities?*',route=>route.fulfill({json:{id:'city',name:'Cambridge',slug:'cambridge-test',county:'Middlesex',source_version:'2026-11-01',imported_at:'2026-11-01',coverage:{},boundary:{type:'Polygon',coordinates:[[[-71.15,42.35],[-71.08,42.35],[-71.08,42.4],[-71.15,42.4],[-71.15,42.35]]]}}}));
 await page.route('**/rest/v1/issues?*',route=>route.fulfill({json:rows}));
 await page.route('**/functions/v1/common-api',route=>{
  const request = route.request().postDataJSON();
  if (request?.action !== 'issue-list-photos') return route.continue();
  expect(request.public_ids).toEqual(['case-1']);
  return route.fulfill({json:{'case-1':'/brand/common-mark.png'}});
 });
 await page.route('**/rest/v1/rpc/search_places',route=>route.fulfill({json:[{id:'city',name:'Cambridge',slug:'cambridge-test',county:'Middlesex'}]}));
 await page.route('**/rest/v1/rpc/town_commons_city_summaries',route=>route.fulfill({json:[
  {name:'Cambridge',slug:'cambridge-test',point:point(-71.11,42.37),reports:4,verified_fixed:1},
 ]}));
 await page.context().grantPermissions(['geolocation']);
 await page.context().setGeolocation({latitude:42.37,longitude:-71.11});
 await page.goto('/#/town-commons');
 await expect(page.getByRole('heading',{name:'Published reports map'})).toBeVisible();
 await expect(page.getByText('Map centered on your location.')).toBeVisible();
 await expect(page.locator('.city-issue-pin')).toHaveCount(0);
 await expect(page.locator('.town-summary-pin')).toHaveCount(1);
 await page.getByRole('button',{name:'Fit cities'}).click();
 await expect(page.getByText('1 city with published reports · 1 in this view')).toBeVisible();
 await page.getByText('Browse published reports',{exact:true}).click();
 await expect(page.locator('.public-issue-list')).toContainText('Raised concrete at the crosswalk.');
 await expect(page.getByRole('img',{name:'Report photo for Broken sidewalk'})).toBeVisible();
 await page.getByRole('button',{name:/Cambridge 4 reports.*25% fixed/}).click();
 await expect(page.getByLabel('25% verified-fix rate',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Open city'}).click();
 await expect(page).toHaveURL(/#\/town-commons\/cambridge-test$/);
 const summary = page.getByRole('complementary',{name:'Cambridge report summary'});
 await expect(summary.getByRole('heading',{name:'Cambridge, Massachusetts'})).toBeVisible();
 await expect(summary.getByText('Total reports')).toBeVisible();
 await expect(summary.getByLabel('25% verified-fix rate',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Cambridge issue map'})).toBeVisible();
 await expect(page.locator('.public-issue-list')).toContainText('Raised concrete at the crosswalk.');
 await expect(page.getByRole('img',{name:'Report photo for Broken sidewalk'})).toBeVisible();
 await expect(page.locator('.city-issue-pin')).toHaveCount(3);
 await expect(page.locator('.common-city-pin > img').first()).toHaveAttribute('src', /common-map-pin\.png$/);
 await expect(page.getByText('3 mapped cases · 1 without a public location · 3 in this view')).toBeVisible();
 await expect(page.locator('.map-area').first()).toContainText('2 open');
 await page.locator('.map-area').first().click();
 await expect(page.getByText('3 mapped cases · 1 without a public location · 2 in this view')).toBeVisible();
 await page.getByRole('button',{name:'Fit city',exact:true}).click();
 await page.getByRole('button',{name:'Fit reports',exact:true}).click();
 await page.getByRole('button',{name:'Report concentrations',exact:true}).click();
 await expect(page.getByRole('button',{name:'Report concentrations'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.city-issue-pin')).toHaveCount(0);
 await page.getByRole('button',{name:'Report concentrations',exact:true}).click();
 await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('Sidewalk obstruction');
 await expect(page.locator('.city-issue-pin')).toHaveCount(1);
 await expect(page.locator('.category-counts')).toContainText('Sidewalk obstruction');
 await expect(page.locator('.category-counts')).not.toContainText('Litter');
 await page.locator('.city-issue-pin').click();
 await expect(page.locator('.city-selected-case')).toContainText('Broken sidewalk');
 await expect(page.locator('.map-report-preview').getByRole('link', { name: 'Mark as fixed' })).toHaveAttribute('href', '#/issues/case-1?action=fixed');
 await expect(page.locator('.map-report-preview').getByRole('img',{name:'Report photo for Broken sidewalk'})).toBeVisible();
 await expect(page.locator('.map-preview-connector')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
 await page.locator('.city-map-frame').screenshot({path:info.outputPath('city-map.png')});
 await page.locator('.city-selected-case').getByRole('link',{name:'View report'}).click();
 await expect(page).toHaveURL(/issues\/case-1/);
});

