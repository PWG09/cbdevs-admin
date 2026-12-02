import { describe, expect, it } from "vitest";
import { dashboardMoney, formatTotals } from "@/lib/dashboard-metrics";

const project = (id: string, deliveryStatus: string, amount: number, currency = "MXN") => ({ id, deliveryStatus, amount, currency });
const payment = (projectId: string | null, amount: number, status = "paid", currency = "MXN") => ({ projectId, amount, status, currency });

describe("dashboardMoney", () => {
  it("does not invent revenue when no payment was recorded", () => {
    // Regression: a project marked "Pago inicial recibido" with an agreed deposit used to show as income.
    const { revenue, receivable } = dashboardMoney([project("a", "En desarrollo", 15000)], []);
    expect(revenue).toEqual({});
    expect(receivable).toEqual({ MXN: 15000 });
  });

  it("counts only paid payments as revenue", () => {
    const { revenue } = dashboardMoney([project("a", "En desarrollo", 15000)], [
      payment("a", 5000), payment("a", 3000, "pending"), payment("a", 1000, "failed"), payment("a", 900, "refunded"),
    ]);
    expect(revenue).toEqual({ MXN: 5000 });
  });

  it("subtracts paid amounts from receivables and never goes negative", () => {
    const { receivable } = dashboardMoney(
      [project("a", "En desarrollo", 15000), project("b", "Entregado", 1000)],
      [payment("a", 5000), payment("b", 2000)],
    );
    expect(receivable).toEqual({ MXN: 10000 });
  });

  it("ignores quotes and paused/cancelled projects for receivables", () => {
    const { receivable } = dashboardMoney([project("a", "Cotizado", 20000), project("b", "Pausado/Cancelado", 9000)], []);
    expect(receivable).toEqual({});
  });

  it("keeps currencies separate instead of adding them together", () => {
    const { revenue, receivable } = dashboardMoney(
      [project("a", "En desarrollo", 1000, "USD"), project("b", "En desarrollo", 5000)],
      [payment("a", 400, "paid", "USD"), payment("b", 100, "paid", "USD"), payment(null, 250)],
    );
    expect(revenue).toEqual({ USD: 500, MXN: 250 });
    // The USD payment on an MXN project counts as revenue but does not reduce the MXN balance.
    expect(receivable).toEqual({ USD: 600, MXN: 5000 });
  });
});

describe("formatTotals", () => {
  const fmt = (n: number, c: string) => `${c} ${n}`;
  it("shows zero when there is nothing", () => expect(formatTotals({}, fmt)).toBe("MXN 0"));
  it("lists MXN first", () => expect(formatTotals({ USD: 5, MXN: 10, CAD: 1 }, fmt)).toBe("MXN 10 · CAD 1 · USD 5"));
});
