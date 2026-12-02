import { expect, test } from '@playwright/test';

test('guest returns to the report after sign-in and submits private fix evidence', async ({ page }) => {
  const publicId = '77dbfe81-da4d-46cf-9090-4d88e86be89f';
  const user = { id: '87d62878-de51-496b-ae6c-d0152a3e67bb', aud: 'authenticated', role: 'authenticated',
    email: 'reviewer@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };
  await page.route('**/auth/v1/token?grant_type=password', route => route.fulfill({ json: {
    access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer', expires_in: 3600, user,
  } }));
  await page.route('**/rest/v1/rpc/is_following_issue', route => route.fulfill({ json: false }));
  await page.route('**/rest/v1/rpc/case_authority_contacts', route => route.fulfill({ json: [] }));
  await page.route('**/functions/v1/common-api', route => {
    if (route.request().headers()['content-type']?.startsWith('multipart/form-data')) {
      expect(route.request().postData()).toContain('community-check');
      expect(route.request().postData()).toContain('Verified from the sidewalk.');
      expect(route.request().postData()).toContain('common-mark.png');
      return route.fulfill({ json: { pending_review: true } });
    }
    return route.fulfill({ json: { issue: { title: 'Playground gate', public_location: 'Public park',
      maintenance_status: 'open', agency_status: 'none', verification_status: 'unverified',
      routing_delivery_status: 'unavailable', first_reported_at: '2026-11-01T00:00:00Z' },
      events: [], photos: [], warning: { observed_at: '2026-12-01T00:00:00Z' } } });
  });
  await page.goto(`/#/issues/${publicId}?action=fixed`);
  await expect(page.getByText('Reviewed safety concern.')).toBeVisible();
  await page.getByRole('link', { name: 'Sign in to submit a check' }).click();
  await page.getByRole('textbox', { name: 'Email address' }).fill(user.email);
  await page.getByLabel('Password').fill('fixture-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${publicId}\\?action=fixed$`));
  await page.getByLabel('Observation note for the reviewer').fill('Verified from the sidewalk.');
  await page.getByLabel('Recent photo for the reviewer').setInputFiles('public/brand/common-mark.png');
  await page.getByRole('button', { name: 'Mark as fixed' }).click();
  await expect(page.getByText(/Your check is pending evidence review/)).toBeVisible();
});
