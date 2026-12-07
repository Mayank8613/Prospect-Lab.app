export const RANKING_STATS = [
  { target: "MPG_NBA", label: "Minutes" },
  { target: "PTS_PerGame_NBA", label: "Points" },
  { target: "TRB_PerGame_NBA", label: "Rebounds" },
  { target: "AST_PerGame_NBA", label: "Assists" },
  { target: "STL_PerGame_NBA", label: "Steals" },
  { target: "BLK_PerGame_NBA", label: "Blocks" },
  { target: "TO_PerGame_NBA", label: "Turnovers" },
  { target: "FG%_NBA", label: "FG%" },
  { target: "3P%_NBA", label: "3P%" },
  { target: "FT%_NBA", label: "FT%" },
] as const;

export type RankingStatTarget = (typeof RANKING_STATS)[number]["target"];

export interface RankingRow {
  rank: number;
  player: string;
  position: string;
  team: string;
  year: number;
  value: number;
  mockPick: number | null;
  schoolAlumni: number;
  schoolMultiplier: number;
  line: Record<string, number>;
}
