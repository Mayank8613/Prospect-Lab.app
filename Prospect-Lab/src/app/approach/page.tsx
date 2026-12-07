const PHASES = [
  {
    title: "1. Build the historical panel",
    body: "Start from multi-season NCAA and NBA season-total scrapes (2003 onward), then backfill recent seasons from ESPN / Basketball-Reference. Clean commas, percents, and multi-team seasons so every row is a usable player-season.",
  },
  {
    title: "2. Define the translation targets",
    body: "Join each player’s last college season to their first NBA season (draft gap 0–4 years, minimum games filters). Targets are early-NBA minutes, counting stats (PTS/REB/AST/STL/BLK/TO), and shooting rates (FG% / 3P% / FT%). Games played is trained for residual diagnostics but not shown in the product UI.",
  },
  {
    title: "3. Train a walk-forward multi-output Ridge",
    body: "Fit StandardScaler → FeatureBoost → MultiOutputRegressor(Ridge α = 1). College AST, BLK, and TO get feature boosts of ×1.85 / ×1.75 / ×1.65 before Ridge because those signals translate more cleanly than raw scoring. Evaluate with year-based walk-forward folds against a simple college-scaling baseline; MAE / RMSE / R² ship on the model card.",
  },
  {
    title: "4. Fix early-season sample noise",
    body: "Because 2026–27 just tipped off, Prospect Lab requires a rising NCAA games floor (currently 3, +1 each week after Dec 6, 2026). Mid-season GP is also clamped to the training mean at forecast time so sparse samples do not dominate Ridge.",
  },
  {
    title: "5. Official draft-pick × position priors",
    body: "Average rookie NBA stats for official draft picks #1–#60 (2003–2025), split by position group (guard / wing / big). ESPN 2027 mock slot sets the pick; listed position sets the role. PPG/MPG come from the pick slot; REB/AST/BLK come from the position bucket. Blend weight: ~35% prior / ~65% Ridge for lottery mocks, ~28% / ~72% otherwise. Non-mocked players only get a light position prior (~18% max).",
  },
  {
    title: "6. Weight college competition via NBA alumni",
    body: "Count historical NCAA→NBA alumni per school. Feed SchoolNBAAlumni into Ridge and apply a ×0.68–×1.18 multiplier on counting stats afterward. Soft-schedule scorers at thin-pipeline programs get discounted; blue bloods keep more of their production signal. Shooting % targets skip this multiplier (rates are skill, not volume).",
  },
  {
    title: "7. Scout-informed PPG uplifts",
    body: "Elite college shooters (3P% over 40% and ≥2.0 3PM) get a PPG lift that scales with volume and efficiency. High foul-drawers (≥5.0 FTA/g) get a separate PPG lift with a light FT% kicker — paint pressure and free throws translate well. Both surface in scout notes and contribution charts.",
  },
  {
    title: "8. Discount players off the ESPN mock",
    body: "No mock slot means a weaker draft-pathway signal. Non-mocked prospects are weighted at ×0.72 on counting production and FG%/3P%/FT%, and ×0.55 on minutes, so % / minutes leaderboards favor the mocked board.",
  },
  {
    title: "9. Ship an explainable scout desk",
    body: "Searchable 2026–27 catalog, contribution charts, scout notes, rankings by projected counting and shooting stats, model card, Approach, and Contact. Everything is reproducible from scripts under /scripts and artifacts under /data.",
  },
];

export const metadata = {
  title: "Approach · Prospect Lab",
  description:
    "Full Prospect Lab modeling pipeline: multi-output Ridge, official pick×position priors, school pipeline weights, and scout uplifts.",
};

export default function ApproachPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl">
        <div className="text-xs uppercase tracking-[0.22em] text-court">Approach</div>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">
          How we built the model
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Prospect Lab stacks a walk-forward NCAA→NBA Ridge translator with official
          draft-pick × position priors, school NBA-pipeline strength, early-season game
          filters, and scout-informed shooting / foul-drawing uplifts — then exposes every
          layer on a scout desk.
        </p>
      </div>

      <section className="mt-12 space-y-4">
        {PHASES.map((phase) => (
          <article key={phase.title} className="glass-panel rounded-2xl p-6">
            <h3 className="font-display text-xl tracking-wide text-court">{phase.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              {phase.body}
            </p>
          </article>
        ))}
      </section>

      <section className="mt-14 grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Data",
            body: "NCAA + NBA season totals, ESPN 2027 mock, official draft history 2003–2025, school alumni table.",
          },
          {
            title: "Model",
            body: "Multi-output Ridge v6 (counting + FG%/3P%/FT%) · 35%/28% pick×pos priors · school ×0.68–×1.18 · non-mock ×0.72 / minutes ×0.55.",
          },
          {
            title: "Product",
            body: "Prospect desk, rankings (including shooting %), model card, Approach, and reproducible Python build scripts.",
          },
        ].map((card) => (
          <div key={card.title} className="glass-panel rounded-2xl p-5">
            <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
              {card.title}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-foreground/90">{card.body}</p>
          </div>
        ))}
      </section>

    </div>
  );
}
