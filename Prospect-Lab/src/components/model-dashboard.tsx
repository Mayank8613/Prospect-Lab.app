"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFeatureLabel } from "@/lib/ml/prospect-model";

interface BacktestPayload {
  modelVersion: string;
  training: {
    n: number;
    yearNbaMin: number;
    yearNbaMax: number;
    yearNcaaMin: number;
    yearNcaaMax: number;
  };
  metrics: {
    target: string;
    label: string;
    mae: number;
    rmse: number;
    r2: number;
    baseline_mae: number;
    lift_vs_baseline: number;
    n: number;
  }[];
  folds: { year: number; train_n: number; test_n: number; pts_mae: number }[];
  featureImportance: { feature: string; importance: number }[];
}

export function ModelDashboard() {
  const [data, setData] = useState<BacktestPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/backtest")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load model card");
        setData(json);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load"));
  }, []);

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { label: "Model", value: data.modelVersion },
              { label: "Training transitions", value: String(data.training.n) },
              {
                label: "NBA arrival years",
                value: `${data.training.yearNbaMin}–${data.training.yearNbaMax}`,
              },
            ].map((item) => (
              <Card key={item.label} className="glass-panel border-white/10">
                <CardHeader className="pb-2">
                  <CardDescription>{item.label}</CardDescription>
                  <CardTitle className="font-display text-2xl tracking-wide text-court">
                    {item.value}
                  </CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>

          <Card className="glass-panel border-white/10">
            <CardHeader>
              <CardTitle className="font-display tracking-wide">
                Walk-forward metrics (by first NBA season year)
              </CardTitle>
              <CardDescription>
                Compared against a simple NCAA→NBA scaling baseline. Positive lift means lower MAE.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  <tr className="border-b border-white/10">
                    <th className="py-3 pr-3 font-medium">Target</th>
                    <th className="py-3 pr-3 font-medium">MAE</th>
                    <th className="py-3 pr-3 font-medium">Baseline MAE</th>
                    <th className="py-3 pr-3 font-medium">Lift</th>
                    <th className="py-3 pr-3 font-medium">RMSE</th>
                    <th className="py-3 font-medium">R²</th>
                  </tr>
                </thead>
                <tbody>
                  {data.metrics
                    .filter((row) => row.target !== "GP_NBA")
                    .map((row) => (
                      <tr key={row.target} className="border-b border-white/5">
                        <td className="py-3 pr-3">{row.label}</td>
                        <td className="py-3 pr-3 text-court">{row.mae}</td>
                        <td className="py-3 pr-3">{row.baseline_mae}</td>
                        <td className="py-3 pr-3">{row.lift_vs_baseline}</td>
                        <td className="py-3 pr-3">{row.rmse}</td>
                        <td className="py-3">{row.r2}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card className="glass-panel border-white/10">
            <CardHeader>
              <CardTitle className="font-display tracking-wide">Feature importance</CardTitle>
              <CardDescription>
                Mean absolute Ridge coefficient magnitude across targets (scaled features).
              </CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.featureImportance.slice(0, 12).map((f) => ({
                    name: formatFeatureLabel(f.feature),
                    importance: f.importance,
                  }))}
                >
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#9aa8bd"
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={70}
                  />
                  <YAxis stroke="#9aa8bd" fontSize={12} tickLine={false} width={36} />
                  <Tooltip
                    contentStyle={{
                      background: "#101827",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: 12,
                    }}
                  />
                  <Bar dataKey="importance" fill="#f0a202" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="glass-panel border-white/10">
            <CardHeader>
              <CardTitle className="font-display tracking-wide">Points MAE by fold year</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.folds}>
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis dataKey="year" stroke="#9aa8bd" fontSize={12} tickLine={false} />
                  <YAxis stroke="#9aa8bd" fontSize={12} tickLine={false} width={36} />
                  <Tooltip
                    contentStyle={{
                      background: "#101827",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: 12,
                    }}
                  />
                  <Bar dataKey="pts_mae" fill="#4cc9f0" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </>
      )}

      {!data && !error && (
        <div className="glass-panel rounded-xl px-4 py-16 text-center text-muted-foreground">
          Loading model card…
        </div>
      )}
    </div>
  );
}
