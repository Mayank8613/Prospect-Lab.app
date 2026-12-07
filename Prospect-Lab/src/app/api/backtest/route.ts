import { NextResponse } from "next/server";
import { getModelMeta } from "@/lib/ml/prospect-model";

export async function GET() {
  const meta = getModelMeta();
  return NextResponse.json({
    modelVersion: meta.modelVersion,
    training: meta.training,
    metrics: meta.evaluation.metrics.filter((m) => m.target !== "GP_NBA"),
    folds: meta.evaluation.folds,
    featureImportance: meta.featureImportance,
  });
}
