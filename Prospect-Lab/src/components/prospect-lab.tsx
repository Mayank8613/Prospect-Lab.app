"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProspectTypeahead } from "@/components/prospect-typeahead";
import {
  formatFeatureLabel,
  type ProspectForecast,
  type ProspectRecord,
} from "@/lib/ml/prospect-model";
import { cn, formatStat } from "@/lib/utils";

export function ProspectLab() {
  const searchParams = useSearchParams();
  const deepLinkPlayer = searchParams.get("player");
  const [query, setQuery] = useState(deepLinkPlayer ?? "");
  const [player, setPlayer] = useState<string>(deepLinkPlayer ?? "");
  const [selectedMeta, setSelectedMeta] = useState<ProspectRecord | null>(null);
  const [draftGap, setDraftGap] = useState(1);
  const [forecast, setForecast] = useState<ProspectForecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [selectedStat, setSelectedStat] = useState("PTS_PerGame_NBA");

  useEffect(() => {
    if (deepLinkPlayer) {
      setPlayer(deepLinkPlayer);
      setQuery(deepLinkPlayer);
      fetch(`/api/prospects?q=${encodeURIComponent(deepLinkPlayer)}&limit=5&year=2027`)
        .then(async (res) => {
          const data = await res.json();
          const match = (data.prospects as ProspectRecord[] | undefined)?.find(
            (p) => String(p.Player).toLowerCase() === deepLinkPlayer.toLowerCase(),
          );
          if (match) setSelectedMeta(match);
        })
        .catch(() => undefined);
      return;
    }
    // Seed with a current-season suggestion so the desk isn't empty on first load.
    fetch("/api/prospects?q=&limit=1&year=2027")
      .then(async (res) => {
        const data = await res.json();
        const first = data.prospects?.[0] as ProspectRecord | undefined;
        if (first && !player) {
          setPlayer(String(first.Player));
          setSelectedMeta(first);
          setQuery(String(first.Player));
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkPlayer]);

  useEffect(() => {
    if (!player) return;
    const controller = new AbortController();
    startTransition(async () => {
      setError(null);
      try {
        const params = new URLSearchParams({
          player,
          draftGap: String(draftGap),
        });
        const res = await fetch(`/api/forecast?${params}`, { signal: controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Forecast failed");
        setForecast(data);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Forecast failed");
      }
    });
    return () => controller.abort();
  }, [player, draftGap]);

  const active = useMemo(
    () => forecast?.stats.find((s) => s.target === selectedStat) ?? forecast?.stats[0],
    [forecast, selectedStat],
  );

  return (
    <div className="space-y-6">
      <Card className="glass-panel relative z-20 overflow-visible border-white/10">
        <CardHeader>
          <CardTitle className="font-display text-2xl tracking-wide">Prospect desk</CardTitle>
          <CardDescription>
            Type a 2026–27 college player name and click a suggestion. Players need a
            season-progress minimum of games (3 now, +1 each week) before they appear.
          </CardDescription>
        </CardHeader>
        <CardContent className="relative z-20 grid gap-4 overflow-visible md:grid-cols-[1.4fr_0.8fr]">
          <ProspectTypeahead
            value={query}
            selectedLabel={
              selectedMeta
                ? `${selectedMeta.Player} · ${selectedMeta.Team_NCAA} (${selectedMeta.Year_NCAA})`
                : undefined
            }
            onQueryChange={setQuery}
            onSelect={(prospect) => {
              setSelectedMeta(prospect);
              setPlayer(String(prospect.Player));
              setQuery(String(prospect.Player));
            }}
          />
          <div className="space-y-2 text-sm">
            <span className="text-muted-foreground">Assumed years to NBA: {draftGap}</span>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={draftGap}
              onChange={(e) => setDraftGap(Number(e.target.value))}
              className="w-full accent-court"
            />
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Same year</span>
              <span>1</span>
              <span>2</span>
              <span>3</span>
              <span>4</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {!forecast && !error && (
        <div className="glass-panel rounded-xl px-4 py-10 text-center text-muted-foreground">
          Loading prospect forecast…
        </div>
      )}

      {forecast && (
        <div className={cn("grid gap-6 lg:grid-cols-[1.15fr_0.85fr]", pending && "opacity-80")}>
          <div className="space-y-6">
            <Card className="stat-glow glass-panel border-court/20">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="font-display text-3xl tracking-wide">
                      {forecast.player}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {forecast.team} · NCAA {forecast.year || "—"} · draft gap {forecast.draftGap}{" "}
                      yr
                      {selectedMeta?.inTrainingSet ? " · seen in training transitions" : ""}
                      {forecast.draftPrior
                        ? ` · ESPN mock #${forecast.draftPrior.pick}`
                        : ""}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {forecast.draftPrior && (
                      <Badge className="bg-court/20 text-court hover:bg-court/30">
                        Mock #{forecast.draftPrior.pick}
                        {forecast.draftPrior.positionGroup
                          ? ` · ${forecast.draftPrior.positionGroup}`
                          : ""}{" "}
                        · {Math.round(forecast.draftPrior.priorWeight * 100)}% draft prior
                      </Badge>
                    )}
                    {forecast.schoolStrength && (
                      <Badge
                        className={
                          forecast.schoolStrength.alumni <= 2
                            ? "bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                            : "bg-pine/30 text-emerald-200 hover:bg-pine/40"
                        }
                      >
                        {forecast.schoolStrength.team}: {forecast.schoolStrength.alumni} NBA alumni · ×
                        {forecast.schoolStrength.multiplier}
                      </Badge>
                    )}
                    <Badge className="bg-pine/30 text-emerald-200 hover:bg-pine/40">
                      {forecast.modelVersion}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="mb-3 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                  Projected early-NBA per-game line
                  {forecast.draftPrior
                    ? ` · MPG from historical #${forecast.draftPrior.pick} mocks (${forecast.draftPrior.mpg.low}–${forecast.draftPrior.mpg.high})`
                    : ""}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {forecast.stats.slice(0, 4).map((stat) => (
                    <button
                      key={stat.target}
                      type="button"
                      onClick={() => setSelectedStat(stat.target)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        selectedStat === stat.target
                          ? "border-court/50 bg-court/10"
                          : "border-white/10 bg-white/[0.03] hover:border-white/20",
                      )}
                    >
                      <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                        {stat.label}
                      </div>
                      <div className="mt-1 font-display text-3xl text-court">
                        {formatStat(stat.prediction, 1)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatStat(stat.low)}–{formatStat(stat.high)}
                      </div>
                    </button>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {forecast.stats.slice(4).map((stat) => (
                    <button
                      key={stat.target}
                      type="button"
                      onClick={() => setSelectedStat(stat.target)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        selectedStat === stat.target
                          ? "border-court/50 bg-court/10"
                          : "border-white/10 bg-white/[0.03] hover:border-white/20",
                      )}
                    >
                      <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                        {stat.label}
                      </div>
                      <div className="mt-1 font-display text-2xl">
                        {formatStat(stat.prediction, 1)}
                      </div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="glass-panel border-white/10">
              <CardHeader>
                <CardTitle className="font-display tracking-wide">College input profile</CardTitle>
                <CardDescription>Season-to-date / last available NCAA features.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["PTS/G", forecast.features.PTS_PerGame_NCAA],
                  ["REB/G", forecast.features.TRB_PerGame_NCAA],
                  ["AST/G", forecast.features.AST_PerGame_NCAA],
                  ["FG%", forecast.features["FG%_NCAA"]],
                  ["3P%", forecast.features["3P%_NCAA"]],
                  ["FT%", forecast.features["FT%_NCAA"]],
                  ["STL/G", forecast.features.STL_PerGame_NCAA],
                  ["BLK/G", forecast.features.BLK_PerGame_NCAA],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                  >
                    <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                      {label}
                    </div>
                    <div className="mt-1 font-display text-xl">
                      {formatStat(Number(value), 1)}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            {active && (
              <Card className="glass-panel border-white/10">
                <CardHeader>
                  <CardTitle className="font-display tracking-wide">
                    Why {active.label.toLowerCase()}?
                  </CardTitle>
                  <CardDescription>
                    Top feature contributions for this projection (scaled Ridge effects).
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={active.contributionTop.map((c) => ({
                        name: formatFeatureLabel(c.feature),
                        delta: c.delta,
                      }))}
                      layout="vertical"
                      margin={{ left: 8, right: 12 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                      <XAxis type="number" stroke="#9aa8bd" fontSize={11} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={110}
                        stroke="#9aa8bd"
                        fontSize={11}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "#101827",
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderRadius: 12,
                        }}
                      />
                      <Bar dataKey="delta" fill="#2bb673" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            <Card className="glass-panel border-white/10">
              <CardHeader>
                <CardTitle className="font-display tracking-wide">Scout notes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                {forecast.narrative.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                {forecast.scoutNotes.length > 0 ? (
                  <ul className="space-y-2 pt-2">
                    {forecast.scoutNotes.map((note) => (
                      <li
                        key={note}
                        className="rounded-lg border border-court/20 bg-court/10 px-3 py-2 text-foreground/90"
                      >
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No special risk flags — profile sits near historical translation norms.</p>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2"
                  onClick={async () => {
                    const res = await fetch("/api/prospects?limit=40&year=2027");
                    const data = await res.json();
                    const next = data.prospects?.[Math.floor(Math.random() * (data.prospects?.length || 1))];
                    if (next) {
                      setSelectedMeta(next);
                      setPlayer(String(next.Player));
                      setQuery(String(next.Player));
                    }
                  }}
                >
                  Random 2026–27 prospect
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
