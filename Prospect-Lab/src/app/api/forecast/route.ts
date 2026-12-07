import { NextResponse } from "next/server";
import {
  forecastProspect,
  predictFromFeatures,
  type ProspectFeatures,
} from "@/lib/ml/prospect-model";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const player = searchParams.get("player");
  const draftGap = Number(searchParams.get("draftGap") ?? "1");

  if (!player) {
    return NextResponse.json({ error: "Missing player." }, { status: 400 });
  }

  try {
    const result = forecastProspect(
      player,
      Number.isFinite(draftGap) ? Math.max(0, Math.min(4, draftGap)) : 1,
    );
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Forecast failed." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const features = (body.features ?? {}) as ProspectFeatures;
    const result = predictFromFeatures(features, {
      player: body.player ?? "Custom prospect",
      team: body.team ?? "Custom",
      year: Number(body.year ?? 0),
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Forecast failed." },
      { status: 400 },
    );
  }
}
