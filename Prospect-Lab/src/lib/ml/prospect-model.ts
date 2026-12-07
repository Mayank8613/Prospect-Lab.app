import modelData from "@/data/prospect_model.json";
import officialPriorsData from "@/data/official_pick_priors.json";
import schoolStrengthData from "@/data/school_strength.json";
import { currentMinGames } from "@/lib/min-games";
import type { RankingRow, RankingStatTarget } from "@/lib/ranking-stats";

export type { RankingRow, RankingStatTarget } from "@/lib/ranking-stats";
export { RANKING_STATS } from "@/lib/ranking-stats";

export type ProspectFeatures = Record<string, number>;

export interface ProspectRecord {
  Player: string;
  Team_NCAA: string;
  Year_NCAA: number;
  inTrainingSet?: boolean;
  [key: string]: string | number | boolean | undefined;
}

export interface ProspectPrediction {
  target: string;
  label: string;
  prediction: number;
  low: number;
  high: number;
  modelOnly?: number;
  priorMean?: number;
  contributionTop: { feature: string; delta: number }[];
}

export interface DraftPriorInfo {
  pick: number;
  sourcePlayer: string;
  school?: string;
  position?: string;
  positionGroup?: string;
  priorWeight: number;
  statsModelWeight: number;
  mpg: { mean: number; low: number; high: number; n: number };
}

export interface SchoolStrengthInfo {
  team: string;
  alumni: number;
  multiplier: number;
  tier: string;
  strengthScore: number;
}

export interface ProspectForecast {
  player: string;
  team: string;
  year: number;
  draftGap: number;
  modelVersion: string;
  features: ProspectFeatures;
  stats: ProspectPrediction[];
  draftPrior: DraftPriorInfo | null;
  schoolStrength: SchoolStrengthInfo | null;
  narrative: string[];
  scoutNotes: string[];
}

interface ModelTarget {
  target: string;
  label: string;
  intercept: number;
  coefficients: number[];
}

interface ProspectModelFile {
  modelVersion: string;
  features: string[];
  featureBoost?: Record<string, number>;
  scaler: { mean: number[]; scale: number[] };
  targets: ModelTarget[];
  residualStd: Record<string, number>;
  featureImportance: { feature: string; importance: number }[];
  evaluation: {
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
  };
  training: {
    n: number;
    yearNbaMin: number;
    yearNbaMax: number;
    yearNcaaMin: number;
    yearNcaaMax: number;
  };
  prospects: ProspectRecord[];
}

interface PriorSlot {
  mean: number | null;
  low: number | null;
  high: number | null;
  n: number;
}

type StatPriorBlock = {
  MPG: PriorSlot;
  PPG: PriorSlot;
  RPG: PriorSlot;
  APG: PriorSlot;
  SPG: PriorSlot;
  BPG: PriorSlot;
  TOPG: PriorSlot;
  GP: PriorSlot;
};

interface OfficialPriorsFile {
  method: string;
  basePriorWeight: number;
  lotteryPriorWeight: number;
  byPick: ({ pick: number; sampleSize: number } & StatPriorBlock)[];
  byBucketPosition: Record<string, { pickBucket: string; positionGroup: string; sampleSize: number } & StatPriorBlock>;
  byPosition: Record<string, { positionGroup: string; sampleSize: number } & StatPriorBlock>;
  currentMockApplied: {
    source?: string;
    asOf?: string;
    picks: {
      pick: number;
      player: string;
      position?: string;
      positionGroup?: string;
      pickBucket?: string;
      school?: string;
      priorWeight: number;
      statsModelWeight: number;
      priorSource?: string;
      prior: StatPriorBlock;
    }[];
  };
}

interface SchoolStrengthFile {
  defaultMultiplier: number;
  byTeam: Record<
    string,
    { alumni: number; multiplier: number; tier: string; strengthScore: number }
  >;
}

const model = modelData as ProspectModelFile;
const officialPriors = officialPriorsData as OfficialPriorsFile;
const schoolStrength = schoolStrengthData as SchoolStrengthFile;
const TEAM_ALIASES: Record<string, string> = {
  ALBNY: "UALB",
  ALB: "UALB",
  ALBANY: "UALB",
};

function canonTeam(team: string) {
  const t = String(team || "").trim();
  return TEAM_ALIASES[t.toUpperCase()] ?? TEAM_ALIASES[t] ?? t;
}

export function getSchoolStrength(team: string): SchoolStrengthInfo {
  const key = canonTeam(team);
  const hit = schoolStrength.byTeam[key];
  if (hit) {
    return {
      team: key,
      alumni: hit.alumni,
      multiplier: hit.multiplier,
      tier: hit.tier,
      strengthScore: hit.strengthScore,
    };
  }
  return {
    team: key || "—",
    alumni: 0,
    multiplier: schoolStrength.defaultMultiplier ?? 0.68,
    tier: "no NBA pipeline",
    strengthScore: 0,
  };
}
const REF_MPG =
  officialPriors.byPick.reduce((sum, s) => sum + (s.MPG.mean ?? 0), 0) /
    Math.max(1, officialPriors.byPick.filter((s) => s.MPG.mean != null).length) || 20;

const TARGET_TO_PRIOR: Record<string, keyof StatPriorBlock> = {
  PTS_PerGame_NBA: "PPG",
  TRB_PerGame_NBA: "RPG",
  AST_PerGame_NBA: "APG",
  STL_PerGame_NBA: "SPG",
  BLK_PerGame_NBA: "BPG",
  TO_PerGame_NBA: "TOPG",
  GP_NBA: "GP",
};

const RATE_TARGETS = new Set(["FG%_NBA", "3P%_NBA", "FT%_NBA"]);

function inferPositionGroup(features: ProspectFeatures): "guard" | "wing" | "big" {
  const pts = features.PTS_PerGame_NCAA ?? 0;
  const reb = features.TRB_PerGame_NCAA ?? 0;
  const ast = features.AST_PerGame_NCAA ?? 0;
  const blk = features.BLK_PerGame_NCAA ?? 0;
  if (reb >= 8 || blk >= 1.4) return "big";
  if (ast >= 4.5 && reb <= 6) return "guard";
  if (ast >= 3.2 && pts >= 10 && reb <= 5.5) return "guard";
  return "wing";
}

/** Extra early-NBA PPG for proven college shooters (high volume + >40% 3P). */
function threePointScoringBoost(features: ProspectFeatures): number {
  const pct = features["3P%_NCAA"] ?? 0;
  const makes = features["3PM_PerGame_NCAA"] ?? 0;
  if (pct <= 40 || makes < 2) return 0;
  // Floor +1 PPG once the bar is cleared; scale with volume and efficiency.
  const volume = Math.min(2.2, (makes - 2) * 0.5);
  const efficiency = Math.min(1.25, (pct - 40) * 0.09);
  return round2(1 + volume + efficiency);
}

/** Extra early-NBA PPG for foul-drawers (high college FTA translates well). */
function foulDrawingScoringBoost(features: ProspectFeatures): number {
  const fta = features.FTA_PerGame_NCAA ?? 0;
  // ~top quartile of the 2027 catalog sits near 4.5 FTA; clear "high" at 5+.
  if (fta < 5) return 0;
  const volume = Math.min(2.4, (fta - 5) * 0.4);
  // Light FT% kicker so volume foul-drawers who finish get a bit more credit.
  const ftPct = features["FT%_NCAA"] ?? 0;
  const finishing = ftPct >= 70 ? Math.min(0.7, (ftPct - 70) * 0.035) : 0;
  return round2(0.9 + volume + finishing);
}

/** Non-mock prospects get less NBA pathway weight than ESPN-mocked peers. */
const NON_MOCK_PRODUCTION_SCALE = 0.72;
/** Strong minutes cut — off-board players rarely earn starter run. */
const NON_MOCK_MINUTES_SCALE = 0.55;
/** Match production haircut on FG%/3P%/FT% so % leaderboards aren't all non-mock. */
const NON_MOCK_RATE_SCALE = 0.72;

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function normalizeName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.'']/g, "")
    .replace(/\b(jr|sr|iii|ii|iv)\b/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findMockDraftEntry(player: string) {
  const needle = normalizeName(player);
  const picks = officialPriors.currentMockApplied.picks;
  const exact = picks.find((p) => normalizeName(p.player) === needle);
  if (exact) return exact;
  const loose = picks.find((p) => {
    const n = normalizeName(p.player);
    return n.includes(needle) || needle.includes(n);
  });
  return loose ?? null;
}

export function getModelMeta() {
  return {
    modelVersion: model.modelVersion,
    features: model.features,
    featureImportance: model.featureImportance,
    evaluation: model.evaluation,
    training: model.training,
    residualStd: model.residualStd,
    draftPriorWeight: officialPriors.lotteryPriorWeight,
    basePriorWeight: officialPriors.basePriorWeight,
    mockDraftSource: officialPriors.currentMockApplied.source,
    mockDraftAsOf: officialPriors.currentMockApplied.asOf,
    priorMethod: officialPriors.method,
  };
}

export function listProspects(
  query = "",
  limit = 50,
  year?: number,
): ProspectRecord[] {
  const q = query.trim().toLowerCase();
  const minGames = currentMinGames();
  let rows = model.prospects.filter((p) => Number(p.GP_NCAA ?? 0) >= minGames);
  if (year) {
    rows = rows.filter((p) => Number(p.Year_NCAA) === year);
  }
  if (q) {
    rows = rows.filter((p) => {
      const name = String(p.Player).toLowerCase();
      const team = String(p.Team_NCAA).toLowerCase();
      return name.includes(q) || team.includes(q) || name.split(" ").some((part) => part.startsWith(q));
    });
    rows = rows.sort((a, b) => {
      const an = String(a.Player).toLowerCase();
      const bn = String(b.Player).toLowerCase();
      const aScore = an.startsWith(q) ? 0 : an.includes(` ${q}`) ? 1 : 2;
      const bScore = bn.startsWith(q) ? 0 : bn.includes(` ${q}`) ? 1 : 2;
      if (aScore !== bScore) return aScore - bScore;
      return Number(b.PTS_PerGame_NCAA ?? 0) - Number(a.PTS_PerGame_NCAA ?? 0);
    });
  }
  return rows.slice(0, limit);
}

export function getProspect(player: string): ProspectRecord | undefined {
  const matches = model.prospects.filter(
    (p) => String(p.Player).toLowerCase() === player.toLowerCase(),
  );
  if (!matches.length) return undefined;
  return matches.sort((a, b) => Number(b.Year_NCAA) - Number(a.Year_NCAA))[0];
}

export function featuresFromProspect(
  prospect: ProspectRecord,
  draftGap?: number,
): ProspectFeatures {
  const features: ProspectFeatures = {};
  for (const key of model.features) {
    const value = prospect[key];
    features[key] = typeof value === "number" ? value : Number(value ?? 0);
  }
  if (draftGap != null) features.DraftGap = draftGap;
  return features;
}

function rawModelPredict(features: ProspectFeatures) {
  const boosts = model.featureBoost ?? {};
  const x = model.features.map((f, i) => {
    const raw = features[f] ?? model.scaler.mean[i];
    const scale = model.scaler.scale[i] || 1;
    const standardized = (raw - model.scaler.mean[i]) / scale;
    return standardized * (boosts[f] ?? 1);
  });

  return model.targets.map((target) => {
    let pred = target.intercept;
    const contributions: { feature: string; delta: number }[] = [];
    for (let i = 0; i < model.features.length; i++) {
      const delta = target.coefficients[i] * x[i];
      pred += delta;
      contributions.push({ feature: model.features[i], delta });
    }
    pred = Math.max(0, pred);
    contributions.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    return {
      target: target.target,
      label: target.label,
      prediction: pred,
      contributionTop: contributions.slice(0, 5).map((c) => ({
        feature: c.feature,
        delta: round2(c.delta),
      })),
    };
  });
}

export function predictFromFeatures(
  features: ProspectFeatures,
  meta?: { player?: string; team?: string; year?: number },
): ProspectForecast {
  const mock = meta?.player ? findMockDraftEntry(meta.player) : null;
  const inferredGroup = inferPositionGroup(features);
  const positionGroup = (mock?.positionGroup as "guard" | "wing" | "big" | undefined) ?? inferredGroup;
  const positionPrior = officialPriors.byPosition[positionGroup];
  // Mocked prospects: official pick × position prior. Others: lighter position-only prior.
  const priorBlock: StatPriorBlock | null = mock?.prior ?? positionPrior ?? null;
  const priorWeight = mock
    ? mock.priorWeight
    : positionPrior
      ? Math.min(0.18, officialPriors.basePriorWeight * 0.55)
      : 0;
  const modelWeight = 1 - priorWeight;
  const mpgPrior = priorBlock?.MPG;
  const minutesFactor =
    mpgPrior?.mean && mpgPrior.mean > 0 ? mpgPrior.mean / REF_MPG : 1;
  const school = getSchoolStrength(meta?.team ?? "");
  // Ensure alumni feature is present for Ridge even on custom vectors.
  if (features.SchoolNBAAlumni == null || Number.isNaN(features.SchoolNBAAlumni)) {
    features.SchoolNBAAlumni = school.alumni;
  }

  const raw = rawModelPredict(features);
  const stats: ProspectPrediction[] = [];
  const modelMinutes = raw.find((r) => r.target === "Min_PerGame_NBA");
  const modelMpgRaw = Math.max(0, modelMinutes?.prediction ?? 0);
  // Mock/official pick MPG when available; else Ridge minutes (discounted — no draft pathway signal).
  const effectiveMpg =
    mock && mpgPrior?.mean != null && mpgPrior.mean > 0
      ? mpgPrior.mean
      : Math.max(0, modelMpgRaw * school.multiplier * NON_MOCK_MINUTES_SCALE);
  const minutesFactorEffective =
    effectiveMpg > 0 ? effectiveMpg / REF_MPG : minutesFactor;

  // Minutes first — always present.
  if (mock && mpgPrior?.mean != null) {
    stats.push({
      target: "MPG_NBA",
      label: "Minutes",
      prediction: round2(mpgPrior.mean),
      low: round2(mpgPrior.low ?? mpgPrior.mean),
      high: round2(mpgPrior.high ?? mpgPrior.mean),
      modelOnly: round2(modelMpgRaw),
      priorMean: round2(mpgPrior.mean),
      contributionTop: [
        { feature: "Official draft-slot MPG", delta: round2(mpgPrior.mean) },
        { feature: `${positionGroup} · pick #${mock.pick}`, delta: 0 },
      ],
    });
  } else {
    const std = model.residualStd.Min_PerGame_NBA ?? 5;
    stats.push({
      target: "MPG_NBA",
      label: "Minutes",
      prediction: round2(effectiveMpg),
      low: round2(Math.max(0, effectiveMpg - 1.28 * std)),
      high: round2(effectiveMpg + 1.28 * std),
      modelOnly: round2(modelMpgRaw),
      contributionTop: [
        ...(modelMinutes?.contributionTop.slice(0, 4) ?? []),
        {
          feature: `School pipeline x${school.multiplier}`,
          delta: round2(effectiveMpg - modelMpgRaw),
        },
      ],
    });
  }

  for (const row of raw) {
    // Surfaced above as MPG_NBA; GP is not shown in forecast UI.
    if (row.target === "Min_PerGame_NBA" || row.target === "GP_NBA") continue;

    const priorKey = TARGET_TO_PRIOR[row.target];
    const priorSlot = priorKey && priorBlock ? priorBlock[priorKey] : null;
    const priorMean = priorSlot?.mean ?? null;
    const isRate = RATE_TARGETS.has(row.target);

    // Counting stats scale with expected minutes + school pipeline.
    // Shooting rates stay on a 0–100 scale (no minutes multiplier).
    const scale = isRate
      ? 1
      : row.target === "GP_NBA"
        ? 1
        : Math.min(1.85, Math.max(0.55, minutesFactorEffective));
    const schoolMult = isRate
      ? 1
      : row.target === "GP_NBA"
        ? Math.min(1, school.multiplier)
        : school.multiplier;
    const modelAdj = row.prediction * scale * schoolMult;

    let blended = modelAdj;
    if (!isRate && priorMean != null && priorWeight > 0) {
      // Draft prior is only lightly touched by school strength (lottery signal stays).
      const priorSchool = 0.9 + 0.1 * school.multiplier;
      blended = modelWeight * modelAdj + priorWeight * priorMean * priorSchool;
    }
    blended = Math.max(0, blended);
    if (isRate) {
      blended = Math.min(100, blended);
    }

    const shooterBoost =
      row.target === "PTS_PerGame_NBA" ? threePointScoringBoost(features) : 0;
    const foulBoost =
      row.target === "PTS_PerGame_NBA" ? foulDrawingScoringBoost(features) : 0;
    if (shooterBoost + foulBoost > 0) {
      blended += shooterBoost + foulBoost;
    }

    // No ESPN mock slot → weigh production (and rates a bit) lower than mocked peers.
    const preMockHaircut = blended;
    const mockScale = !mock
      ? isRate
        ? NON_MOCK_RATE_SCALE
        : row.target === "GP_NBA"
          ? 1
          : NON_MOCK_PRODUCTION_SCALE
      : 1;
    if (mockScale !== 1) {
      blended *= mockScale;
      if (isRate) blended = Math.min(100, Math.max(0, blended));
    }

    const std = model.residualStd[row.target] ?? 1;
    const band = priorMean != null ? 1.05 * std : 1.28 * std;
    const low = isRate
      ? Math.max(0, Math.min(100, blended - band))
      : Math.max(0, blended - band);
    const high = isRate ? Math.min(100, blended + band) : blended + band;

    stats.push({
      target: row.target,
      label: row.label,
      prediction: round2(blended),
      low: round2(low),
      high: round2(high),
      modelOnly: round2(row.prediction),
      priorMean: priorMean != null ? round2(priorMean) : undefined,
      contributionTop: [
        ...row.contributionTop.slice(0, 3),
        ...(isRate
          ? []
          : [
              {
                feature: `School pipeline x${school.multiplier}`,
                delta: round2(modelAdj - row.prediction * scale),
              },
            ]),
        ...(priorMean != null && !isRate
          ? [{ feature: `Draft/pos prior (${positionGroup})`, delta: round2(priorMean - modelAdj) }]
          : []),
        ...(shooterBoost > 0
          ? [{ feature: "Elite college 3P volume/efficiency", delta: shooterBoost }]
          : []),
        ...(foulBoost > 0
          ? [{ feature: "Foul-drawing / high FTA", delta: foulBoost }]
          : []),
        ...(mockScale !== 1
          ? [
              {
                feature: `No mock slot ×${mockScale}`,
                delta: round2(blended - preMockHaircut),
              },
            ]
          : []),
      ],
    });
  }

  const pts = stats.find((s) => s.target === "PTS_PerGame_NBA");
  const ast = stats.find((s) => s.target === "AST_PerGame_NBA");
  const reb = stats.find((s) => s.target === "TRB_PerGame_NBA");
  const mpg = stats.find((s) => s.target === "MPG_NBA");

  const narrative = [
    `${meta?.player ?? "This prospect"} projects to about ${pts?.prediction ?? "—"} PPG, ${reb?.prediction ?? "—"} RPG, and ${ast?.prediction ?? "—"} APG in an early NBA season.`,
    mpg
      ? mock
        ? `Minutes from official draft-slot history for pick #${mock.pick}: ${mpg.prediction} MPG (${mpg.low}–${mpg.high}).`
        : `Minutes from Ridge translation (no mock slot): ${mpg.prediction} MPG (${mpg.low}–${mpg.high}), scaled by school pipeline.`
      : `No minutes estimate available.`,
    mock
      ? `Blend: ${(modelWeight * 100).toFixed(0)}% Ridge + ${(priorWeight * 100).toFixed(0)}% official #${mock.pick} ${positionGroup} prior (PPG/MPG by pick; REB/AST/BLK by position bucket).`
      : `No ESPN mock slot — ${(priorWeight * 100).toFixed(0)}% ${positionGroup} rookie-position prior + Ridge (${model.modelVersion}).`,
    `${school.team} school strength: ${school.alumni} historical NBA alumni (${school.tier}) → ×${school.multiplier} on translated production.`,
  ];

  const scoutNotes: string[] = [];
  if (mock) {
    scoutNotes.push(
      `ESPN 2027 mock: #${mock.pick} ${mock.position ?? ""} (${positionGroup}). Official-draft priors raise lottery scoring while keeping position-realistic REB/AST.`,
    );
  } else {
    scoutNotes.push(
      `Not on the ESPN 2027 mock — production ×${NON_MOCK_PRODUCTION_SCALE}, minutes ×${NON_MOCK_MINUTES_SCALE}, shooting % ×${NON_MOCK_RATE_SCALE} vs mocked peers (weaker draft-pathway signal).`,
    );
    scoutNotes.push(`Inferred role group: ${positionGroup} (from college usage profile).`);
  }
  if (school.alumni <= 2) {
    scoutNotes.push(
      `${school.team} has ${school.alumni} tracked NBA alumni — high college scoring likely comes against softer competition; projection discounted (×${school.multiplier}).`,
    );
  } else if (school.alumni >= 15) {
    scoutNotes.push(
      `${school.team} is a ${school.tier} (${school.alumni} NBA alumni) — production carries more weight against stronger historical competition (×${school.multiplier}).`,
    );
  }
  if ((features.PTS_PerGame_NCAA ?? 0) >= 18) {
    scoutNotes.push("High college scoring volume — translation risk depends on usage, efficiency, and schedule strength.");
  }
  if ((features.AST_PerGame_NCAA ?? 0) >= 5) {
    scoutNotes.push("Creation profile: assist rate is a positive signal for on-ball NBA minutes.");
  }
  if ((features.BLK_PerGame_NCAA ?? 0) >= 1.5 || (features.TRB_PerGame_NCAA ?? 0) >= 9) {
    scoutNotes.push("Size/athleticism indicators (boards or blocks) support a defensive/rebounding role.");
  }
  if ((features.DraftGap ?? 1) >= 3) {
    scoutNotes.push("Longer draft gap assumption increases uncertainty — older prospects often have narrower NBA windows.");
  }
  if ((features["3P%_NCAA"] ?? 0) > 40 && (features["3PM_PerGame_NCAA"] ?? 0) >= 2) {
    const boost = threePointScoringBoost(features);
    scoutNotes.push(
      `Elite college shooter: ${Number(features["3PM_PerGame_NCAA"]).toFixed(1)} 3PM on ${Number(features["3P%_NCAA"]).toFixed(1)}% — PPG projection lifted by +${boost.toFixed(1)}.`,
    );
  } else if ((features["3P%_NCAA"] ?? 0) >= 36 && (features["3PA_PerGame_NCAA"] ?? 0) >= 4) {
    scoutNotes.push("Stretch shooting volume/efficiency is a modern NBA translation enhancer.");
  }
  if ((features.FTA_PerGame_NCAA ?? 0) >= 5) {
    const boost = foulDrawingScoringBoost(features);
    scoutNotes.push(
      `Foul-drawing profile: ${Number(features.FTA_PerGame_NCAA).toFixed(1)} FTA/g — paint pressure that translates; PPG lifted by +${boost.toFixed(1)}.`,
    );
  }

  const draftPrior: DraftPriorInfo | null = mock
    ? {
        pick: mock.pick,
        sourcePlayer: mock.player,
        school: mock.school,
        position: mock.position,
        positionGroup,
        priorWeight: mock.priorWeight,
        statsModelWeight: mock.statsModelWeight,
        mpg: {
          mean: round2(mock.prior.MPG.mean ?? 0),
          low: round2(mock.prior.MPG.low ?? 0),
          high: round2(mock.prior.MPG.high ?? 0),
          n: mock.prior.MPG.n ?? 0,
        },
      }
    : null;

  return {
    player: meta?.player ?? "Custom prospect",
    team: meta?.team ?? "—",
    year: meta?.year ?? 0,
    draftGap: features.DraftGap ?? 1,
    modelVersion: model.modelVersion,
    features,
    stats,
    draftPrior,
    schoolStrength: school,
    narrative,
    scoutNotes,
  };
}

export function forecastProspect(player: string, draftGap = 1): ProspectForecast {
  const prospect = getProspect(player);
  if (!prospect) {
    throw new Error(`Prospect not found: ${player}`);
  }
  const minGames = currentMinGames();
  if (Number(prospect.GP_NCAA ?? 0) < minGames) {
    throw new Error(
      `${prospect.Player} has only ${prospect.GP_NCAA} games; need at least ${minGames} (increases by 1 each week).`,
    );
  }
  const features = featuresFromProspect(prospect, draftGap);
  const predictFeatures = { ...features };
  // Avoid mid-season small samples dominating via raw GP: clamp GP feature to training mean.
  predictFeatures.GP_NCAA =
    model.scaler.mean[model.features.indexOf("GP_NCAA")] ?? features.GP_NCAA;
  const forecast = predictFromFeatures(predictFeatures, {
    player: String(prospect.Player),
    team: String(prospect.Team_NCAA),
    year: Number(prospect.Year_NCAA),
  });
  // Keep raw college GP in the returned feature card.
  forecast.features = features;
  return forecast;
}

export function formatFeatureLabel(feature: string) {
  return feature
    .replace(/_NCAA$/g, "")
    .replace(/_PerGame/g, "/G")
    .replace(/_/g, " ")
    .replace("DraftGap", "Draft gap (yrs)")
    .replace("NCAA Seasons", "NCAA seasons")
    .replace("SchoolNBAAlumni", "School NBA alumni");
}

export function sampleFeatureDefaults(): ProspectFeatures {
  const means: ProspectFeatures = {};
  model.features.forEach((f, i) => {
    means[f] = round1(model.scaler.mean[i]);
  });
  means.DraftGap = 1;
  return means;
}

export function rankProspects(
  stat: RankingStatTarget = "PTS_PerGame_NBA",
  year = 2027,
  limit = 100,
  draftGap = 1,
): RankingRow[] {
  // Prefer higher-usage college lines first so we score the meaningful board quickly.
  const pool = listProspects("", 5000, year)
    .slice()
    .sort(
      (a, b) => Number(b.PTS_PerGame_NCAA ?? 0) - Number(a.PTS_PerGame_NCAA ?? 0),
    )
    .slice(0, Math.max(limit * 8, 400));

  const scored: Omit<RankingRow, "rank">[] = [];

  for (const prospect of pool) {
    try {
      const forecast = forecastProspect(String(prospect.Player), draftGap);
      const line: Record<string, number> = {};
      for (const s of forecast.stats) {
        line[s.target] = s.prediction;
      }
      const value = line[stat];
      if (value == null || Number.isNaN(value)) continue;
      const position =
        forecast.draftPrior?.position?.trim() ||
        (forecast.draftPrior?.positionGroup
          ? forecast.draftPrior.positionGroup.charAt(0).toUpperCase() +
            forecast.draftPrior.positionGroup.slice(1)
          : inferPositionGroup(forecast.features).replace(/^\w/, (c) => c.toUpperCase()));
      scored.push({
        player: forecast.player,
        position,
        team: forecast.team,
        year: forecast.year,
        value,
        mockPick: forecast.draftPrior?.pick ?? null,
        schoolAlumni: forecast.schoolStrength?.alumni ?? 0,
        schoolMultiplier: forecast.schoolStrength?.multiplier ?? 1,
        line,
      });
    } catch {
      /* skip under min-games or missing */
    }
  }

  scored.sort((a, b) => b.value - a.value || a.player.localeCompare(b.player));
  return scored.slice(0, limit).map((row, i) => ({ ...row, rank: i + 1 }));
}
