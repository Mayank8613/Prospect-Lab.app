"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  RANKING_STATS,
  type RankingRow,
  type RankingStatTarget,
} from "@/lib/ranking-stats";
import { cn, formatStat } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export function RankingsBoard({
  initialStat = "PTS_PerGame_NBA",
  initialRows = [],
}: {
  initialStat?: RankingStatTarget;
  initialRows?: RankingRow[];
}) {
  const [stat, setStat] = useState<RankingStatTarget>(initialStat);
  const [rows, setRows] = useState<RankingRow[]>(initialRows);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (stat === initialStat && initialRows.length > 0) {
      setRows(initialRows);
      return;
    }
    const controller = new AbortController();
    startTransition(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/rankings?stat=${stat}&year=2027&limit=75`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Rankings failed");
        setRows(data.rankings ?? []);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Rankings failed");
      }
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stat, initialStat, initialRows.length]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {RANKING_STATS.map((option) => (
          <button
            key={option.target}
            type="button"
            onClick={() => setStat(option.target)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-sm transition",
              stat === option.target
                ? "bg-court text-primary-foreground"
                : "border border-white/15 bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div
        className={cn(
          "glass-panel overflow-hidden rounded-2xl border border-white/10",
          pending && "opacity-70",
        )}
      >
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-white/[0.03] text-left text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">#</th>
                <th className="px-4 py-3 font-medium">Player</th>
                <th className="px-4 py-3 font-medium">Position</th>
                <th className="px-4 py-3 font-medium">Team</th>
                <th className="px-4 py-3 font-medium">
                  {RANKING_STATS.find((s) => s.target === stat)?.label ?? "Stat"}
                </th>
                <th className="px-4 py-3 font-medium">MPG</th>
                <th className="px-4 py-3 font-medium">PTS</th>
                <th className="px-4 py-3 font-medium">REB</th>
                <th className="px-4 py-3 font-medium">AST</th>
                <th className="px-4 py-3 font-medium">FG%</th>
                <th className="px-4 py-3 font-medium">3P%</th>
                <th className="px-4 py-3 font-medium">FT%</th>
                <th className="px-4 py-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.player}-${row.team}`} className="border-t border-white/5">
                  <td className="px-4 py-3 font-display text-lg text-court">{row.rank}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/forecast?player=${encodeURIComponent(row.player)}`}
                      className="font-medium text-foreground hover:text-court"
                    >
                      {row.player}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{row.position || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{row.team}</td>
                  <td className="px-4 py-3 font-display text-xl text-court">
                    {formatStat(row.value, 1)}
                  </td>
                  <td className="px-4 py-3">{formatStat(row.line.MPG_NBA, 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line.PTS_PerGame_NBA, 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line.TRB_PerGame_NBA, 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line.AST_PerGame_NBA, 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line["FG%_NBA"], 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line["3P%_NBA"], 1)}</td>
                  <td className="px-4 py-3">{formatStat(row.line["FT%_NBA"], 1)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {row.mockPick != null && (
                        <Badge className="bg-court/20 text-court hover:bg-court/30">
                          Mock #{row.mockPick}
                        </Badge>
                      )}
                      <Badge className="bg-white/5 text-muted-foreground hover:bg-white/10">
                        {row.schoolAlumni} alumni · ×{row.schoolMultiplier}
                      </Badge>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && !pending && (
                <tr>
                  <td colSpan={13} className="px-4 py-10 text-center text-muted-foreground">
                    No ranked prospects yet for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
