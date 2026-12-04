"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText, Printer } from "lucide-react";
import { monthNameFr } from "@yghr/core";
import { Button, Card, CardHeader, cn, EmptyState, Skeleton, StatusPill, td, th } from "@yghr/ui";
import { api } from "@/lib/api";
import { hm, num, timeIn } from "@/lib/format";

type Report = {
  employee: { id: string; name: string; position: string | null; service: string | null };
  summary: { contractType: string | null; weeklyHours: number | null; hourlyRate: number | null; monthlyBase: number | null; worked: number; normal: number; night: number; overtime: number; absentDays: number; absentMinutes: number; weeks: number[] } | null;
  rows: { date: string; shift: string; firstIn: string | null; lastOut: string | null; status: string; worked: number; normal: number; night: number; overtime: number; late: number }[];
};

const STATUS: Record<string, [string, "success" | "warning" | "danger" | "info" | "neutral"]> = {
  PRESENT: ["Présent", "success"], DONE: ["Sortie", "neutral"], LATE: ["En retard", "warning"], ABSENT: ["Absent", "danger"], LEAVE: ["Congé", "info"], OFF: ["Repos", "neutral"],
};
const hours = (minutes: number) => `${(minutes / 60).toFixed(2)} h`;
const bounds = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return { from: `${ym}-01`, to: `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}` };
};
const shiftMonth = (ym: string, amount: number) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + amount, 1)).toISOString().slice(0, 7);
};

export function EmployeeActivityReport({ employeeId, today, tz }: { employeeId: string; today: string; tz: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const range = bounds(month);
  const query = useQuery({
    queryKey: ["employee-activity-report", employeeId, range],
    queryFn: () => api<Report>(`/api/reports/activity/employee/${employeeId}?from=${range.from}&to=${range.to}`),
  });
  const data = query.data;
  return (
    <div className="printable-report" id="employee-activity-report">
      <Card className="no-print mb-4 flex flex-wrap items-center gap-2 p-3">
        <Button size="icon" variant="ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent"><ChevronLeft /></Button>
        <span className="min-w-36 text-center font-display font-semibold capitalize">{monthNameFr(Number(month.slice(5)))} {month.slice(0, 4)}</span>
        <Button size="icon" variant="ghost" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= today.slice(0, 7)} aria-label="Mois suivant"><ChevronRight /></Button>
        <Button className="ml-auto" variant="secondary" onClick={() => window.print()}><Printer /> Imprimer le rapport</Button>
      </Card>
      {!data ? <Card className="space-y-3 p-5">{[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-10" />)}</Card> : (
        <div className="space-y-4">
          <Card className="activity-report-summary p-5 sm:p-7">
            <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
              <div><h2 className="font-display text-xl font-bold">Rapport mensuel d’activité</h2><p className="mt-1 text-sm text-muted">{monthNameFr(Number(month.slice(5)))} {month.slice(0, 4)} · {data.employee.name}</p></div>
              <div className="text-right text-sm"><div className="font-semibold">{data.employee.position ?? "Salarié"}</div><div className="text-muted">{data.employee.service ?? ""}</div></div>
            </div>
            {data.summary && <>
              <div className="activity-report-kpis mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[["Heures travaillées", hours(data.summary.worked)], ["Heures normales", hours(data.summary.normal)], ["Heures de nuit", hours(data.summary.night)], ["Heures supplémentaires", hours(data.summary.overtime)], ["Jours absents", String(data.summary.absentDays)], ["Heures d’absence", hours(data.summary.absentMinutes)]].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-border bg-surface-2/50 p-3"><div className="text-xs text-muted">{label}</div><div className="mt-1 font-display text-lg font-bold tabular">{value}</div></div>
                ))}
              </div>
              <div className="activity-report-meta mt-5 grid gap-2 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
                <div><span className="text-muted">Contrat : </span>{data.summary.contractType ?? "—"}</div>
                <div><span className="text-muted">Heures par semaine : </span>{data.summary.weeklyHours ?? "—"}</div>
                {data.summary.hourlyRate !== null && <div><span className="text-muted">Taux horaire : </span>{num(data.summary.hourlyRate, 2)} DH</div>}
                {data.summary.monthlyBase !== null && <div><span className="text-muted">Salaire de base : </span>{num(data.summary.monthlyBase, 2)} DH</div>}
              </div>
            </>}
          </Card>
          <Card>
            <CardHeader title="Détail des journées" subtitle={`${data.rows.length} journée${data.rows.length > 1 ? "s" : ""} enregistrée${data.rows.length > 1 ? "s" : ""}`} />
            {data.rows.length === 0 ? <EmptyState icon={<FileText />} title="Aucune journée enregistrée">Les présences et les heures apparaîtront ici après les pointages.</EmptyState> : (
              <div className="activity-report-table-wrap overflow-x-auto"><table className="activity-report-table w-full min-w-[850px]">
                <colgroup><col className="report-col-date" /><col className="report-col-shift" /><col className="report-col-time" /><col className="report-col-time" /><col className="report-col-status" /><col className="report-col-work" /><col className="report-col-night" /><col className="report-col-late" /></colgroup>
                <thead><tr>{["Date", "Horaire prévu", "Entrée", "Sortie", "Statut", "Heures travaillées", "Nuit", "Retard"].map((label) => <th key={label} className={th}>{label}</th>)}</tr></thead>
                <tbody>{data.rows.map((row) => { const [label, tone] = STATUS[row.status] ?? ["—", "neutral" as const]; return (
                  <tr key={row.date}>
                    <td className={td}>{new Date(`${row.date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "short", timeZone: tz })}</td>
                    <td className={cn(td, "font-mono text-xs")}>{row.shift}</td>
                    <td className={cn(td, "font-mono")}>{timeIn(row.firstIn, tz) || "—"}</td>
                    <td className={cn(td, "font-mono")}>{timeIn(row.lastOut, tz) || "—"}</td>
                    <td className={td}><StatusPill tone={tone}>{label}</StatusPill></td>
                    <td className={cn(td, "font-mono tabular")}>{row.worked ? hm(row.worked) : "—"}</td>
                    <td className={cn(td, "font-mono tabular")}>{row.night ? hm(row.night) : "—"}</td>
                    <td className={td}>{row.late ? `${row.late} min` : "—"}</td>
                  </tr>
                ); })}</tbody>
              </table></div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
