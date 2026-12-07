import { NextResponse } from "next/server";
import { listProspects } from "@/lib/ml/prospect-model";
import { currentMinGames } from "@/lib/min-games";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  const limit = Number(searchParams.get("limit") ?? "60");
  const year = searchParams.get("year");
  const yearNum = year ? Number(year) : undefined;

  return NextResponse.json({
    minGames: currentMinGames(),
    prospects: listProspects(q, Number.isFinite(limit) ? limit : 60, yearNum),
  });
}
