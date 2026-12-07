import { RankingsBoard } from "@/components/rankings-board";

export const metadata = {
  title: "Rankings · Prospect Lab",
  description:
    "2026–27 college prospect rankings by projected early-NBA minutes, points, rebounds, and more.",
};

export default function RankingsPage() {
  // Load client-side so first paint stays fast; API scores the board on demand.
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl">
        <div className="text-xs uppercase tracking-[0.22em] text-court">Rankings</div>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">
          2026–27 projection board
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Sort the current college class by projected early-NBA minutes, points, rebounds,
          assists, steals, blocks, and related counting stats — using the same Ridge + mock
          prior + school-pipeline model as the prospect desk.
        </p>
      </div>

      <div className="mt-10">
        <RankingsBoard initialStat="PTS_PerGame_NBA" initialRows={[]} />
      </div>
    </div>
  );
}
