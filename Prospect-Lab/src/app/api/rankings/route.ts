import { NextResponse } from "next/server";
import { RANKING_STATS, type RankingStatTarget } from "@/lib/ranking-stats";
import { rankProspects } from "@/lib/ml/prospect-model";

const ALLOWED = new Set(RANKING_STATS.map((s) => s.target));

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const stat = (searchParams.get("stat") ?? "PTS_PerGame_NBA") as RankingStatTarget;
  const year = Number(searchParams.get("year") ?? "2027");
  const limit = Math.min(250, Math.max(10, Number(searchParams.get("limit") ?? "75")));

  if (!ALLOWED.has(stat)) {
    return NextResponse.json(
      { error: `Invalid stat. Use one of: ${[...ALLOWED].join(", ")}` },
      { status: 400 },
    );
  }

  const rankings = rankProspects(
    stat,
    Number.isFinite(year) ? year : 2027,
    limit,
    1,
  );

  return NextResponse.json({
    stat,
    year: Number.isFinite(year) ? year : 2027,
    limit,
    count: rankings.length,
    rankings,
  });
}
