import Link from "next/link";
import { ArrowRight, BrainCircuit, GraduationCap, LineChart } from "lucide-react";
import { forecastProspect } from "@/lib/ml/prospect-model";
import { formatStat } from "@/lib/utils";

export default function HomePage() {
  let stokes: ReturnType<typeof forecastProspect> | null = null;
  try {
    stokes = forecastProspect("Tyran Stokes", 1);
  } catch {
    stokes = null;
  }

  const sampleStats = [
    {
      label: "MPG",
      value: formatStat(stokes?.stats.find((s) => s.target === "MPG_NBA")?.prediction ?? 30.9, 1),
    },
    {
      label: "PTS",
      value: formatStat(
        stokes?.stats.find((s) => s.target === "PTS_PerGame_NBA")?.prediction ?? 14.0,
        1,
      ),
    },
    {
      label: "REB",
      value: formatStat(
        stokes?.stats.find((s) => s.target === "TRB_PerGame_NBA")?.prediction ?? 6.6,
        1,
      ),
    },
  ];

  return (
    <div>
      <section className="relative overflow-hidden court-grid">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_70%_40%,rgb(240_162_2/0.16),transparent_42%)]" />
        <div className="pointer-events-none absolute -right-24 top-10 h-[28rem] w-[28rem] rounded-full border border-court/25" />
        <div className="pointer-events-none absolute -right-8 top-28 h-[20rem] w-[20rem] rounded-full border border-court/15" />

        <div className="relative mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="fade-up max-w-2xl">
            <div className="font-display text-5xl tracking-[0.14em] text-court sm:text-6xl md:text-7xl">
              PROSPECT LAB
            </div>
            <h1 className="mt-5 max-w-xl text-balance text-3xl font-semibold leading-tight text-foreground sm:text-4xl md:text-5xl">
              Translate college production into NBA outcomes.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
              A scout-and-fan forecasting desk for the 2026–27 class — Ridge translation,
              historical mock-pick priors, and school NBA-pipeline weights.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/forecast"
                className="inline-flex items-center gap-2 rounded-full bg-court px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-[#ffb423]"
              >
                Open Prospect Lab
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/rankings"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-3 text-sm text-foreground transition hover:bg-white/10"
              >
                Class rankings
              </Link>
            </div>
          </div>

          <div className="fade-up-delay-1 relative">
            <div className="glass-panel relative overflow-hidden rounded-3xl p-6 sm:p-8">
              <div className="absolute -right-10 -top-10 size-40 rounded-full bg-court/20 blur-3xl" />
              <div className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                Sample 2026–27 projection
              </div>
              <div className="mt-3 font-display text-4xl tracking-wide">Tyran Stokes</div>
              <div className="mt-1 text-sm text-muted-foreground">
                Kansas · ESPN mock #{stokes?.draftPrior?.pick ?? 1} · early NBA line
              </div>
              <div className="mt-8 grid grid-cols-3 gap-3">
                {sampleStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-white/10 bg-ink/50 p-3 text-center"
                  >
                    <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {stat.label}
                    </div>
                    <div className="mt-1 font-display text-3xl text-court">{stat.value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-6 rounded-2xl border border-pine/30 bg-pine/10 p-4 text-sm text-emerald-100/90">
                Live output from Prospect Lab v3: 35% historical mock-slot prior, KU pipeline
                boost, and early-season min-games filter.
              </div>
              <Link
                href="/forecast?player=Tyran%20Stokes"
                className="mt-4 inline-flex text-sm font-medium text-court hover:underline"
              >
                Open full Stokes forecast →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="fade-up-delay-2 max-w-2xl">
          <h2 className="font-display text-3xl tracking-wide sm:text-4xl">Research that ships</h2>
          <p className="mt-3 text-muted-foreground">
            Prospect Lab turns a scraped NCAA→NBA panel into an explainable forecasting product
            for the current college class.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {[
            {
              icon: GraduationCap,
              title: "NCAA → NBA mapping",
              body: "Last college season features predict early NBA counting stats for scouts and fans.",
            },
            {
              icon: BrainCircuit,
              title: "Priors + pipeline weights",
              body: "Mock-pick history sets minutes baselines; school NBA alumni discount soft schedules.",
            },
            {
              icon: LineChart,
              title: "Explainable desk",
              body: "Contribution charts, rankings, scout notes, and a model card with walk-forward metrics.",
            },
          ].map((item) => (
            <div key={item.title} className="glass-panel rounded-2xl p-6">
              <item.icon className="size-6 text-court" />
              <h3 className="mt-4 font-display text-xl tracking-wide">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
