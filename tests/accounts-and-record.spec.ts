import {test,expect} from '@playwright/test';
test('public record uses real photos and clearly separates example response stages',async({page},info)=>{
 await page.goto('/#/streets-guide');
 const cards=page.locator('#cards .issue');await expect(cards).toHaveCount(3);
 await expect(cards.first()).toContainText('18 days');await expect(cards.first()).toContainText('since first report');
 await expect(cards.first()).toContainText('7');await expect(cards.first()).toContainText('reports since first report');
 await expect(cards.first()).toContainText('No response yet');
 await expect(cards.nth(1)).toContainText('Cleanup planned');await expect(cards.nth(2)).toContainText('Crew assigned');
 for(const card of await cards.all()){await expect(card.locator('.scene img')).toHaveAttribute('src',/photos\/.*-bin.webp/);await expect(card).toContainText('response · Example');}
 await page.locator('#issues').screenshot({path:info.outputPath('public-record.png')});
});
test('My Reports sends guests to account choices and town access stays frontend only',async({page},info)=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/');await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'You',exact:true}).click();
 await expect(page).toHaveURL(/#\/auth$/);
 await expect(page.getByRole('heading',{name:'Community member',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('account-choices.png'),fullPage:true});
 await page.getByRole('button',{name:'Continue as a town or agency'}).click();
 await page.getByRole('textbox',{name:'Town or agency name'}).fill('Example town');await page.getByRole('textbox',{name:'Work email'}).fill('staff@example.org');
 let sent=false;page.on('request',r=>{if(r.method()==='POST')sent=true;});
 await page.getByRole('button',{name:'Continue with town or agency'}).click();await expect(page.getByRole('status')).toContainText('not been sent or saved');expect(sent).toBe(false);
 await page.getByRole('button',{name:'Choose a different account'}).click();await page.getByRole('link',{name:'Continue as a community member'}).click();
 await expect(page).toHaveURL(/#\/auth\/member$/);await expect(page.getByRole('textbox',{name:'Email address',exact:true})).toBeVisible();
 await page.goto('/');await expect(page.getByRole('link',{name:'Log in',exact:true})).toBeVisible();await page.getByRole('link',{name:'Log in',exact:true}).click();await expect(page).toHaveURL(/#\/auth$/);
});

test('signed-in members can see their stats, update their name, and sign out', async ({ page }, info) => {
 const name = 'Alexandra Montgomery-Rivera';
 const user = {
   id: '87d62878-de51-496b-ae6c-d0152a3e67bb', aud: 'authenticated', role: 'authenticated',
   email: 'alex@example.test', app_metadata: {}, user_metadata: { display_name: name },
   created_at: '2026-11-28T00:00:00Z',
 };
 await page.route('**/auth/v1/token?grant_type=password', route => route.fulfill({ json: {
   access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer',
   expires_in: 3600, user,
 } }));
 await page.route('**/auth/v1/user', async route => {
   if (route.request().method() === 'PUT') user.user_metadata = route.request().postDataJSON().data;
   await route.fulfill({ json: user });
 });
 await page.route('**/auth/v1/logout**', route => route.fulfill({ status: 204 }));
 await page.route('**/functions/v1/common-api', route => {
   if (route.request().postDataJSON().action !== 'my-reports') return route.continue();
   return route.fulfill({ json: [
     { id: 'one', created_at: '2026-11-29T12:00:00Z', category: 'Public graffiti', place_label: 'Main Street', status: 'accepted', issue_id: 'case' },
     { id: 'two', created_at: '2026-11-28T12:00:00Z', category: 'Park / trail maintenance', place_label: 'Public park', status: 'under_review', issue_id: null },
   ] });
 });
 await page.route('**/rest/v1/rpc/my_footprint', route => route.fulfill({ json: { reports: 1, improvements: 1, towns: 1, milestones: ["First Spot"] } }));
 await page.route('**/rest/v1/member_community_preferences?**', route => route.fulfill({ json: [] }));
 await page.route('**/rest/v1/member_notifications?**', route => route.fulfill({ json: [] }));

 await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1440, height: 800 });
 await page.goto('/#/auth/member');
 await page.getByLabel('Email address').fill(user.email);
 await page.getByLabel('Password', { exact: true }).fill('test-password');
 await page.getByRole('button', { name: 'Sign in', exact: true }).click();
 const overview = page.getByRole('region', { name: 'Welcome, ' + name });
 await expect(overview.locator('dd')).toHaveText(['2', '1', '1']);
 await expect(overview.getByRole('link', { name: 'Start a report' })).toHaveAttribute('href', '#/report');
 expect((await overview.boundingBox())!.y).toBeLessThan(125);
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
 const trigger = page.getByRole('button', { name, exact: true });
 const logo = (await page.getByRole('link', { name: 'Common home', exact: true }).boundingBox())!;
 const quickReport = (await page.locator('.switch-town').boundingBox())!;
 expect(logo.x + logo.width).toBeLessThanOrEqual(quickReport.x);
 await expect(page.getByRole('link', { name: 'Log in', exact: true })).toHaveCount(0);
 await trigger.click();
 await expect(trigger).toHaveAttribute('aria-expanded', 'true');
 await trigger.press('Escape');
 await expect(trigger).toBeFocused();
 await expect(trigger).toHaveAttribute('aria-expanded', 'false');
 await trigger.click();
 await page.screenshot({ path: info.outputPath('signed-in-home.png') });
 await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'You', exact: true }).click();
 const impact = page.getByRole('region', { name: 'My footprint', exact: true });
 await expect(impact).toBeVisible();
 await expect(impact.getByText('First Spot')).toBeVisible();
 const reportSearch = page.getByLabel('Search your reports');
 expect((await impact.boundingBox())!.y).toBeLessThan((await reportSearch.boundingBox())!.y);
 await expect(page.getByRole('heading', { name: 'Graffiti' })).toBeVisible();
 await trigger.click();
 await page.getByRole('link', { name: 'My Account', exact: true }).click();
 await page.getByLabel('Display name').fill('Alex Rivera');
 await page.getByRole('button', { name: 'Save name' }).click();
 await expect(page.getByText('Your name was saved.')).toBeVisible();
 await page.getByRole('button', { name: 'Alex Rivera', exact: true }).click();
 await page.getByRole('button', { name: 'Sign out', exact: true }).click();
 await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
 await expect(page.locator('.member-overview')).toHaveCount(0);
});
