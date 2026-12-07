import { Suspense } from "react";
import { ProspectLab } from "@/components/prospect-lab";

export const metadata = {
  title: "Prospect Lab",
  description: "NCAA to NBA prospect forecasting for scouts and fans.",
};

export default function ForecastPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 max-w-2xl">
        <div className="text-xs uppercase tracking-[0.22em] text-court">Prospect Lab</div>
        <h1 className="mt-2 font-display text-4xl tracking-wide">College → NBA projections</h1>
        <p className="mt-3 text-muted-foreground">
          Search 2026–27 college players with autocomplete and generate early-NBA per-game
          forecasts from your historical panel plus freshly scraped recent seasons.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="glass-panel rounded-xl px-4 py-10 text-center text-muted-foreground">
            Loading prospect desk…
          </div>
        }
      >
        <ProspectLab />
      </Suspense>
    </div>
  );
}
