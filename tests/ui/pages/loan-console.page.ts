// Page Object for the Line of Credit Console: tests talk in business actions, locators live here only.
import { expect, type Locator, type Page } from '@playwright/test';

export class LoanConsolePage {
  readonly page: Page;
  readonly error: Locator;
  readonly accountSection: Locator;
  readonly status: Locator;
  readonly availableLimit: Locator;
  readonly principal: Locator;
  readonly interestDue: Locator;
  readonly feesDue: Locator;
  readonly totalOutstanding: Locator;
  readonly lastAllocation: Locator;

  constructor(page: Page) {
    this.page = page;
    this.error = page.getByTestId('error');
    this.accountSection = page.locator('#account');
    this.status = page.getByTestId('status');
    this.availableLimit = page.getByTestId('available-limit');
    this.principal = page.getByTestId('principal');
    this.interestDue = page.getByTestId('interest-due');
    this.feesDue = page.getByTestId('fees-due');
    this.totalOutstanding = page.getByTestId('total-outstanding');
    this.lastAllocation = page.getByTestId('last-allocation');
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
    await expect(this.page.getByRole('heading', { name: 'Line of Credit Console' })).toBeVisible();
  }

  async openAccount(customerName: string, creditLimit: number, annualRatePct: number): Promise<void> {
    const form = this.page.getByRole('group', { name: 'Open account' });
    await form.getByLabel('Customer name').fill(customerName);
    await form.getByLabel('Credit limit (THB)').fill(String(creditLimit));
    await form.getByLabel('Annual rate (%)').fill(String(annualRatePct));
    await form.getByRole('button', { name: 'Open account' }).click();
    await expect(this.accountSection).toBeVisible();
  }

  async drawdown(amount: number): Promise<void> {
    await this.submit('Drawdown', 'Amount (THB)', amount, 'Draw down');
  }

  async accrueInterest(days: number): Promise<void> {
    await this.submit('Accrue interest', 'Days', days, 'Accrue');
  }

  async repay(amount: number): Promise<void> {
    await this.submit('Repayment', 'Amount (THB)', amount, 'Repay');
  }

  private async submit(group: string, label: string, value: number, button: string): Promise<void> {
    const form = this.page.getByRole('group', { name: group });
    await form.getByLabel(label).fill(String(value));
    await form.getByRole('button', { name: button }).click();
  }
}
