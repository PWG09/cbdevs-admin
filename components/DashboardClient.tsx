"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CircleDollarSign, FolderKanban, Inbox, Wrench } from "lucide-react";
import { listProjects, type AdminProject } from "@/lib/data/projects";
import { db, getWorkspace } from "@/lib/data/workspace";
import { dashboardMoney, formatTotals, upcomingDeliveries, valueByMonth, type MetricPayment } from "@/lib/dashboard-metrics";
import { formatDate, formatMoney, relativeDays } from "@/lib/format";
import { isOverdue, OPEN_STATUSES, type LeadStatus } from "@/lib/leads";

type LeadStats = { fresh: number; open: number; overdue: number; won: number };

async function loadPayments(): Promise<MetricPayment[]> {
  const { organizationId } = await getWorkspace();
  const { data, error } = await db().from("cbdevs_payments").select("project_id, amount, currency, status")
    .eq("organization_id", organizationId).eq("status", "paid").limit(5000);
  if (error) throw error;
  return data.map((r) => ({ projectId: r.project_id, amount: Number(r.amount || 0), currency: r.currency, status: r.status }));
}

async function loadLeadStats(): Promise<LeadStats> {
  const { organizationId } = await getWorkspace();
  const { data, error } = await db().from("cbdevs_inquiries").select("status, next_follow_up_at")
    .eq("organization_id", organizationId).in("status", [...OPEN_STATUSES, "won"]);
  if (error) throw error;
  const leads = data as { status: LeadStatus; next_follow_up_at: string | null }[];
  const count = (test: (lead: (typeof leads)[number]) => boolean) => leads.filter(test).length;
  return {
    fresh: count((l) => l.status === "new"),
    open: count((l) => OPEN_STATUSES.includes(l.status)),
    overdue: count((l) => isOverdue(l)),
    won: count((l) => l.status === "won"),
  };
}

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("es-MX", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));

export default function DashboardClient() {
  // undefined = loading, null = could not be loaded
  const [projects, setProjects] = useState<AdminProject[] | null>();
  const [payments, setPayments] = useState<MetricPayment[] | null>();
  const [leads, setLeads] = useState<LeadStats | null>();

  useEffect(() => {
    let active = true;
    const load = <T,>(request: Promise<T>, set: (value: T | null) => void) => {
      request.then((value) => active && set(value)).catch((error) => {
        console.error("[DASHBOARD_LOAD_FAILED]", error);
        if (active) set(null);
      });
    };
    load(listProjects(), setProjects);
    load(loadPayments(), setPayments);
    load(loadLeadStats(), setLeads);
    return () => { active = false; };
  }, []);

  const money = useMemo(() => (projects && payments ? dashboardMoney(projects, payments) : null), [projects, payments]);
  const chart = useMemo(() => valueByMonth(projects ?? []), [projects]);
  const upcoming = useMemo(() => upcomingDeliveries(projects ?? []), [projects]);
  const highest = Math.max(1, ...chart.months.map((m) => m.amount));

  const count = (...statuses: string[]) => projects?.filter((p) => statuses.includes(p.deliveryStatus)).length ?? "—";
  const failed = projects === null || payments === null;
  const cards = [
    { label: "Proyectos activos", value: count("En desarrollo", "En revisión"), icon: FolderKanban, note: "En desarrollo o revisión" },
    { label: "En mantenimiento", value: count("En mantenimiento"), icon: Wrench, note: "Clientes recurrentes" },
    { label: "Ingresos registrados", value: money ? formatTotals(money.revenue, formatMoney) : "—", icon: CircleDollarSign, note: "Pagos confirmados" },
    { label: "Pagos pendientes", value: money ? formatTotals(money.receivable, formatMoney) : "—", icon: AlertTriangle, note: "Por cobrar en proyectos activos" },
  ];

  return (
    <div className="mx-auto max-w-[1500px] space-y-6">
      <div>
        <div className="mono-label">OVERVIEW / CBDEVS</div>
        <h1 className="mt-1 text-3xl font-bold">Dashboard</h1>
        <p className="mt-1 text-sm text-cb-muted">Estado operativo de CBDEVS en una sola vista.</p>
      </div>

      {failed && (
        <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
          No se pudieron cargar todos los datos. Revisa tu conexión y recarga la página.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, note }) => (
          <div key={label} className="panel p-5">
            <div className="w-fit rounded-xl bg-cb-panel2 p-2.5 text-cb-amber"><Icon size={19} /></div>
            <div className="mt-5 text-2xl font-bold">{value}</div>
            <div className="mt-1 text-sm text-slate-300">{label}</div>
            <div className="mt-3 font-mono text-[10px] uppercase tracking-wider text-slate-400">{note}</div>
          </div>
        ))}
      </div>

      {leads && (
        <section className="panel flex flex-col gap-4 p-5 md:flex-row md:items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-cb-panel2 p-2.5 text-cb-amber"><Inbox size={19} /></div>
            <div>
              <div className="mono-label">SALES / LEADS</div>
              <h2 className="mt-0.5 text-lg font-semibold">Leads del sitio web</h2>
            </div>
          </div>
          <dl className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4 md:px-6">
            {([
              ["Nuevos", leads.fresh, leads.fresh ? "text-cb-amber" : "text-slate-300"],
              ["Abiertos", leads.open, "text-slate-200"],
              ["Seguimientos vencidos", leads.overdue, leads.overdue ? "text-red-300" : "text-slate-300"],
              ["Ganados", leads.won, "text-emerald-300"],
            ] as const).map(([label, value, color]) => (
              <div key={label}>
                <dt className="text-xs text-slate-400">{label}</dt>
                <dd className={`mt-0.5 text-xl font-bold ${color}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <Link href="/leads" className="btn-ghost">Ver leads</Link>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="panel p-5">
          <div className="mono-label">PROJECT VALUE</div>
          <h2 className="mt-1 text-lg font-semibold">Valor por mes de inicio ({chart.currency})</h2>
          {chart.months.length ? (
            <ul className="mt-5 flex h-64 gap-3">
              {chart.months.map((m) => (
                <li key={m.month} className="flex min-w-0 flex-1 flex-col items-center text-center">
                  <div className="flex w-full flex-1 flex-col items-center justify-end">
                    <span className="text-[11px] text-slate-300">
                      {new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 }).format(m.amount)}
                    </span>
                    <div
                      className="mt-1 w-full max-w-16 rounded-t-md bg-cb-amber"
                      style={{ height: `${Math.max(1, (m.amount / highest) * 80)}%` }}
                      title={`${formatMoney(m.amount, chart.currency)} · ${m.projects} proyecto(s)`}
                    />
                  </div>
                  <span className="mt-2 text-xs text-slate-300">{monthLabel(m.month)}</span>
                  <span className="text-[11px] text-slate-400">{m.projects} proy.</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid h-64 place-items-center text-sm text-slate-400">
              {projects === undefined ? "Cargando…" : "No hay proyectos para graficar."}
            </div>
          )}
        </section>

        <section className="panel p-5">
          <div className="mono-label">NEXT ACTIONS</div>
          <h2 className="mt-1 text-lg font-semibold">Próximas entregas</h2>
          <div className="mt-5 space-y-3">
            {upcoming.map((p) => (
              <Link key={p.id} href={`/projects/${p.id}`} className="flex justify-between gap-3 rounded-xl border border-cb-line bg-cb-bg p-3 hover:border-slate-500">
                <span className="min-w-0"><b>{p.name}</b><span className="mt-1 block text-xs text-cb-muted">{p.clientName}</span></span>
                <span className="shrink-0 text-right text-xs text-cb-amber">
                  {formatDate(p.estimatedDelivery)}<span className="mt-1 block text-slate-400">{relativeDays(p.estimatedDelivery)}</span>
                </span>
              </Link>
            ))}
            {projects && !upcoming.length && <p className="text-sm text-slate-400">No hay entregas programadas.</p>}
          </div>
          <div className="mt-5 rounded-xl border border-cb-line bg-cb-panel2 p-3 text-xs text-slate-300">
            <CalendarClock size={15} className="mb-2 text-cb-teal" />
            Revisa mantenimientos próximos y proyectos sin actividad reciente.
          </div>
        </section>
      </div>
    </div>
  );
}
