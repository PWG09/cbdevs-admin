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

export interface MonthValue { month: string; amount: number; projects: number }

/**
 * Agreed project value per start month: the latest `limit` months with projects, oldest first.
 * Uses one currency (the most used one) because amounts in different currencies cannot be added up.
 * Months are read from the stored `YYYY-MM-DD` text, so time zones never move a project to another month.
 */
export function valueByMonth(projects: { startDate: string; currency: string; amount: number }[], limit = 6): { currency: string; months: MonthValue[] } {
  const dated = projects.filter((p) => /^\d{4}-\d{2}/.test(p.startDate));
  const uses: Totals = {};
  for (const p of dated) add(uses, p.currency, 1);
  const currency = Object.entries(uses).sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]?.[0] ?? "MXN";

  const months = new Map<string, MonthValue>();
  for (const p of dated) {
    if (p.currency !== currency) continue;
    const month = p.startDate.slice(0, 7);
    const entry = months.get(month) ?? { month, amount: 0, projects: 0 };
    months.set(month, { month, amount: round(entry.amount + p.amount), projects: entry.projects + 1 });
  }
  return { currency, months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-limit) };
}

/** Open work with a delivery date, soonest first. Finished and cancelled projects are left out. */
export function upcomingDeliveries<T extends { deliveryStatus: string; estimatedDelivery: string }>(projects: T[], limit = 4): T[] {
  return projects
    .filter((p) => p.estimatedDelivery && ["Cotizado", "En desarrollo", "En revisión"].includes(p.deliveryStatus))
    .sort((a, b) => a.estimatedDelivery.localeCompare(b.estimatedDelivery))
    .slice(0, limit);
}
