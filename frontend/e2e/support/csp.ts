import type { Page } from '@playwright/test';

// Shared by csp.spec.ts (public pages) and csp-admin.spec.ts (authenticated admin screens).

/** Collects securitypolicyviolation events fired while loading `path`. `waitUntil` should be 'networkidle' for an
 * authenticated SPA screen: 'load' fires before ProtectedRoute resolves auth and the screen's own data/image fetch. */
export async function collectViolations(page: Page, path: string, waitUntil: 'load' | 'networkidle' = 'load'): Promise<string[]> {
  const violations: string[] = [];

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e: SecurityPolicyViolationEvent) => {
      (window as any).__cspViolations = (window as any).__cspViolations || [];
      (window as any).__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });

  await page.goto(path, { waitUntil });

  const v: string[] = await page.evaluate(() => (window as any).__cspViolations || []);
  v.forEach(msg => violations.push(`${path} → ${msg}`));
  return violations;
}
