export type Currency = string;
export type Totals = Record<Currency, number>;

export interface MetricProject {
  id: string;
  deliveryStatus: string;
  currency: string;
  amount: number;
}

export interface MetricPayment {
  projectId: string | null;
  amount: number;
  currency: string;
  status: string;
}

/** Projects whose agreed amount is actually owed (work started or delivered). Quotes and paused/cancelled work are not receivables. */
const RECEIVABLE_DELIVERY = new Set(["En desarrollo", "En revisión", "Entregado", "En mantenimiento"]);

const round = (n: number) => Math.round(n * 100) / 100;
const add = (totals: Totals, currency: string, amount: number) => {
  totals[currency] = round((totals[currency] ?? 0) + amount);
};

/**
 * Dashboard money figures built only from recorded data:
 * - revenue: payments with status `paid` (what was really received), per currency.
 * - receivable: for active/delivered projects, agreed amount minus that project's paid payments
 *   in the project's currency, never negative, per currency.
 * Agreed deposits or payment-status labels never count as income on their own.
 */
export function dashboardMoney(projects: MetricProject[], payments: MetricPayment[]): { revenue: Totals; receivable: Totals } {
  const revenue: Totals = {};
  const paidByProject = new Map<string, number>();
  const currencyByProject = new Map(projects.map((p) => [p.id, p.currency]));

  for (const payment of payments) {
    if (payment.status !== "paid" || !(payment.amount > 0)) continue;
    add(revenue, payment.currency, payment.amount);
    if (payment.projectId && currencyByProject.get(payment.projectId) === payment.currency) {
      paidByProject.set(payment.projectId, (paidByProject.get(payment.projectId) ?? 0) + payment.amount);
    }
  }

  const receivable: Totals = {};
  for (const project of projects) {
    if (!RECEIVABLE_DELIVERY.has(project.deliveryStatus) || !(project.amount > 0)) continue;
    const owed = project.amount - (paidByProject.get(project.id) ?? 0);
    if (owed > 0) add(receivable, project.currency, owed);
  }
  return { revenue, receivable };
}

/** "$5,000.00 MXN · US$200.00" style label; "$0.00" when empty. MXN first, then alphabetical. */
export function formatTotals(totals: Totals, format: (amount: number, currency: string) => string): string {
  const entries = Object.entries(totals).filter(([, v]) => v > 0)
    .sort(([a], [b]) => (a === "MXN" ? -1 : b === "MXN" ? 1 : a.localeCompare(b)));
  if (!entries.length) return format(0, "MXN");
  return entries.map(([currency, amount]) => format(amount, currency)).join(" · ");
}
