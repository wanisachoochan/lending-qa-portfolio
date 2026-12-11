// End-to-end UI journeys through the Line of Credit Console, using the Page Object Model.
import { test, expect } from '@playwright/test';
import { LoanConsolePage } from './pages/loan-console.page.ts';

test.describe('Line of Credit Console', () => {
  let loanConsole: LoanConsolePage;

  test.beforeEach(async ({ page }) => {
    loanConsole = new LoanConsolePage(page);
    await loanConsole.goto();
  });

  test('opens an account and shows the full limit available', async () => {
    await loanConsole.openAccount('UI Customer', 50_000, 16);

    await expect(loanConsole.status).toHaveText('ACTIVE');
    await expect(loanConsole.availableLimit).toHaveText('50,000.00');
    await expect(loanConsole.totalOutstanding).toHaveText('0.00');
  });

  test('full lifecycle: drawdown, accrue interest, repay with the correct allocation', async () => {
    await loanConsole.openAccount('Lifecycle Customer', 50_000, 16);

    await loanConsole.drawdown(10_000);
    await expect(loanConsole.principal).toHaveText('10,000.00');
    await expect(loanConsole.availableLimit).toHaveText('40,000.00');

    await loanConsole.accrueInterest(30);
    await expect(loanConsole.interestDue).toHaveText('131.51');

    await loanConsole.repay(1_131.51);
    await expect(loanConsole.lastAllocation).toHaveText(
      'Allocated — fees 0.00, interest 131.51, principal 1,000.00',
    );
    await expect(loanConsole.interestDue).toHaveText('0.00');
    await expect(loanConsole.principal).toHaveText('9,000.00');
    await expect(loanConsole.totalOutstanding).toHaveText('9,000.00');
  });

  test('shows the API error when a drawdown exceeds the available limit', async () => {
    await loanConsole.openAccount('Limit Customer', 1_000, 16);

    await loanConsole.drawdown(1_000.01);

    await expect(loanConsole.error).toHaveText('Drawdown exceeds the available credit limit');
    await expect(loanConsole.principal).toHaveText('0.00');
  });

  test('shows a validation error for an amount with too many decimals', async () => {
    await loanConsole.openAccount('Validation Customer', 1_000, 16);

    // The input allows 2 decimals; bypass the browser's own check to prove the API enforces it too.
    await loanConsole.page.locator('#drawdown-form').evaluate((form) => form.setAttribute('novalidate', ''));
    await loanConsole.drawdown(10.005);

    await expect(loanConsole.error).toHaveText('amount must have at most 2 decimal places');
  });
});
