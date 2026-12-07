#!/usr/bin/env python3
"""Official draft-pick × position-group rookie averages for Prospect Lab priors."""

from __future__ import annotations

import json
import math
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
SCRAPED = RAW / "scraped"
SRC = ROOT / "src" / "data"

STAT_KEYS = ["MPG", "PPG", "RPG", "APG", "SPG", "BPG", "TOPG", "GP"]

# Raise lottery influence vs the old flat 35% mock-only blend.
# Lower draft-prior share so collegiate translation (esp. AST/BLK/TO) drives more of the line.
BASE_PRIOR_WEIGHT = 0.28
LOTTERY_PRIOR_WEIGHT = 0.35  # picks 1-14


def normalize_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", str(name))
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace(".", "").replace("'", "").replace("'", "")
    s = re.sub(r"\b(jr|sr|iii|ii|iv)\b", "", s)
    s = re.sub(r"[^a-z0-9\s-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def name_keys(name: str) -> set[str]:
    n = normalize_name(name)
    parts = n.split()
    keys = {n}
    if len(parts) >= 2:
        keys.add(f"{parts[0]} {parts[-1]}")
        keys.add(f"{parts[0][0]} {parts[-1]}")
    return keys


def position_group_from_label(label: str | None) -> str:
    """Map listed positions using the primary (first) token."""
    s = (label or "").upper().strip()
    if not s:
        return "wing"
    primary = s.split("/")[0].strip()
    if primary in {"C", "PF"} or primary.endswith("C"):
        return "big"
    if primary in {"PG", "SG"}:
        return "guard"
    if primary in {"SF"}:
        return "wing"
    # Fallback on full string
    if "C" in s and "G" not in s:
        return "big"
    if "PF" in s and "SF" not in s.split("/")[0]:
        return "big"
    if "PG" in s or "SG" in s:
        return "guard"
    return "wing"


def position_group_from_rates(mpg: float, ppg: float, rpg: float, apg: float, bpg: float) -> str:
    """Infer guard/wing/big from rookie rates when no listed position."""
    if mpg <= 0:
        return "wing"
    reb_rate = rpg / max(mpg, 1) * 36
    ast_rate = apg / max(mpg, 1) * 36
    blk_rate = bpg / max(mpg, 1) * 36
    if reb_rate >= 9.5 or blk_rate >= 1.6:
        return "big"
    if ast_rate >= 5.5 and reb_rate <= 7.5:
        return "guard"
    if ast_rate >= 4.0 and reb_rate <= 6.5:
        return "guard"
    return "wing"


def pick_bucket(pick: int) -> str:
    if pick <= 5:
        return "1-5"
    if pick <= 14:
        return "6-14"
    if pick <= 30:
        return "15-30"
    return "31-60"


def mean_ci(values: list[float], z: float = 1.28) -> dict:
    arr = np.asarray(values, dtype=float)
    arr = arr[~np.isnan(arr)]
    n = int(len(arr))
    if n == 0:
        return {"mean": None, "low": None, "high": None, "n": 0, "std": None, "sem": None}
    mean = float(arr.mean())
    std = float(arr.std(ddof=1)) if n > 1 else 0.0
    sem = std / math.sqrt(n) if n > 0 else 0.0
    half = z * sem if n > 1 else max(0.8, 0.15 * abs(mean))
    return {
        "mean": round(mean, 2),
        "low": round(max(0.0, mean - half), 2),
        "high": round(mean + half, 2),
        "n": n,
        "std": round(std, 2),
        "sem": round(sem, 3),
    }


def load_nba_seasons() -> pd.DataFrame:
    nba = pd.read_csv(RAW / "nba_stats_all_years.csv", low_memory=False)
    recent = SCRAPED / "nba_stats_2025_2027.csv"
    if recent.exists():
        nba = pd.concat([nba, pd.read_csv(recent, low_memory=False)], ignore_index=True)
        nba = nba.drop_duplicates(subset=["Player", "Year", "Team"], keep="last")

    for col in ["GP", "Min", "PTS", "TRB", "AST", "STL", "BLK", "TO"]:
        nba[col] = (
            nba[col]
            .astype(str)
            .str.replace(",", "", regex=False)
            .replace({"nan": np.nan, "": np.nan})
        )
        nba[col] = pd.to_numeric(nba[col], errors="coerce")

    nba = nba.dropna(subset=["Player", "Year", "GP"])
    nba = nba[nba["GP"] > 0].copy()
    g = (
        nba.groupby(["Player", "Year"], as_index=False)[
            ["GP", "Min", "PTS", "TRB", "AST", "STL", "BLK", "TO"]
        ]
        .sum()
    )
    g["MPG"] = g["Min"] / g["GP"]
    g["PPG"] = g["PTS"] / g["GP"]
    g["RPG"] = g["TRB"] / g["GP"]
    g["APG"] = g["AST"] / g["GP"]
    g["SPG"] = g["STL"] / g["GP"]
    g["BPG"] = g["BLK"] / g["GP"]
    g["TOPG"] = g["TO"] / g["GP"]
    g["norm"] = g["Player"].map(normalize_name)
    return g


def match_rookie(player: str, draft_year: int, seasons: pd.DataFrame, by_norm: dict) -> dict | None:
    keys = name_keys(player)
    names: set[str] = set()
    for k in keys:
        for row in by_norm.get(k, []):
            names.add(str(row["Player"]))
    if not names:
        parts = normalize_name(player).split()
        if len(parts) >= 2:
            last, initial = parts[-1], parts[0][0]
            for norm, rows in by_norm.items():
                rp = norm.split()
                if len(rp) >= 2 and rp[-1] == last and rp[0].startswith(initial):
                    for row in rows:
                        names.add(str(row["Player"]))
    if not names:
        return None

    target = draft_year + 1
    pool = seasons[seasons["Player"].isin(names)]
    exact = pool[(pool["Year"] == target) & (pool["GP"] >= 5)]
    if not exact.empty:
        row = exact.sort_values("GP", ascending=False).iloc[0]
    else:
        window = pool[(pool["Year"] >= target) & (pool["Year"] <= target + 2) & (pool["GP"] >= 5)]
        if window.empty:
            return None
        row = window.sort_values(["Year", "GP"], ascending=[True, False]).iloc[0]

    return {
        "matchedPlayer": row["Player"],
        "nbaYear": int(row["Year"]),
        "MPG": float(row["MPG"]),
        "PPG": float(row["PPG"]),
        "RPG": float(row["RPG"]),
        "APG": float(row["APG"]),
        "SPG": float(row["SPG"]),
        "BPG": float(row["BPG"]),
        "TOPG": float(row["TOPG"]),
        "GP": float(row["GP"]),
    }


def summarize(rows: list[dict]) -> dict:
    out = {"sampleSize": len(rows)}
    for key in STAT_KEYS:
        out[key] = mean_ci([float(r[key]) for r in rows if r.get(key) is not None])
    return out


def load_mock_positions() -> dict[tuple[int, str], str]:
    """Map (draftYear, normalized name) → listed mock position from Draft Review."""
    path = SCRAPED / "tdr_mock_drafts_2003_2026.json"
    if not path.exists():
        return {}
    mocks = json.loads(path.read_text())
    out: dict[tuple[int, str], str] = {}
    for row in mocks.get("picks", []):
        year = int(row["draftYear"])
        pos = str(row.get("position") or "").strip()
        if not pos:
            continue
        for key in name_keys(row["player"]):
            out[(year, key)] = pos
    return out


def main() -> None:
    drafts = json.loads((SCRAPED / "official_nba_drafts_2003_2025.json").read_text())
    seasons = load_nba_seasons()
    mock_pos = load_mock_positions()
    by_norm: dict[str, list] = defaultdict(list)
    for player, group in seasons.groupby("Player"):
        rep = group.sort_values("Year").iloc[0]
        for k in name_keys(str(player)):
            by_norm[k].append(rep)

    matched: list[dict] = []
    listed_pos = 0
    for p in drafts["picks"]:
        if p["draftYear"] >= 2026:
            continue
        hit = match_rookie(p["player"], p["draftYear"], seasons, by_norm)
        if not hit:
            continue
        listed = None
        for key in name_keys(p["player"]):
            listed = mock_pos.get((int(p["draftYear"]), key))
            if listed:
                break
        if listed:
            group = position_group_from_label(listed)
            listed_pos += 1
        else:
            group = position_group_from_rates(
                hit["MPG"], hit["PPG"], hit["RPG"], hit["APG"], hit["BPG"]
            )
        matched.append(
            {
                **p,
                **hit,
                "listedPosition": listed,
                "positionGroup": group,
                "pickBucket": pick_bucket(int(p["pick"])),
            }
        )
    print(f"Positions from mocks: {listed_pos}/{len(matched)}")

    print(f"Matched {len(matched)} / {len(drafts['picks'])} official picks to rookies")

    by_pick: dict[int, dict] = {}
    for pick in range(1, 61):
        subset = [r for r in matched if int(r["pick"]) == pick]
        by_pick[pick] = {"pick": pick, **summarize(subset)}

    # Position × pick-bucket cells (stable samples)
    by_bucket_pos: dict[str, dict] = {}
    for bucket in ("1-5", "6-14", "15-30", "31-60"):
        for group in ("guard", "wing", "big"):
            subset = [
                r
                for r in matched
                if r["pickBucket"] == bucket and r["positionGroup"] == group
            ]
            key = f"{bucket}|{group}"
            by_bucket_pos[key] = {
                "pickBucket": bucket,
                "positionGroup": group,
                **summarize(subset),
            }
            print(
                f"{key}: n={len(subset)} PPG={by_bucket_pos[key]['PPG']['mean']} "
                f"RPG={by_bucket_pos[key]['RPG']['mean']} APG={by_bucket_pos[key]['APG']['mean']}"
            )

    # Overall position baselines (undrafted / no-mock fallback)
    by_pos: dict[str, dict] = {}
    for group in ("guard", "wing", "big"):
        subset = [r for r in matched if r["positionGroup"] == group]
        by_pos[group] = {"positionGroup": group, **summarize(subset)}

    def compose_prior(overall: dict, cell: dict | None, group: str) -> tuple[dict, str]:
        """MPG/PPG from official pick slot; REB/AST/BLK from position×bucket when stable."""
        use_pos = bool(cell and cell["sampleSize"] >= 8)
        prior = {}
        for key in STAT_KEYS:
            if key in {"MPG", "PPG", "GP"}:
                prior[key] = overall[key]
            elif use_pos:
                prior[key] = cell[key]
            else:
                # Fall back to overall position baseline if bucket cell is thin.
                pos_base = by_pos.get(group)
                prior[key] = pos_base[key] if pos_base and pos_base["sampleSize"] >= 20 else overall[key]
        source = "pick_scoring+position_rates" if use_pos else "overall_pick"
        return prior, source

    espn = json.loads((SCRAPED / "espn_2027_mock_draft.json").read_text())
    applied = []
    for row in espn["picks"]:
        pick = int(row["pick"])
        group = position_group_from_label(row.get("position"))
        bucket = pick_bucket(pick)
        cell = by_bucket_pos.get(f"{bucket}|{group}")
        overall = by_pick[pick]
        prior, source = compose_prior(overall, cell, group)
        weight = LOTTERY_PRIOR_WEIGHT if pick <= 14 else BASE_PRIOR_WEIGHT
        applied.append(
            {
                "pick": pick,
                "player": row["player"],
                "position": row.get("position"),
                "positionGroup": group,
                "pickBucket": bucket,
                "priorWeight": weight,
                "statsModelWeight": round(1 - weight, 2),
                "priorSource": source,
                "prior": prior,
                "overallPickPrior": {k: overall[k] for k in STAT_KEYS},
            }
        )

    payload = {
        "method": (
            "Official NBA draft picks 2003–2025 matched to rookie seasons. Priors are "
            "position-aware (guard/wing/big) within pick buckets 1-5 / 6-14 / 15-30 / 31-60, "
            "falling back to overall pick averages when samples are thin. Lottery picks use "
            f"{LOTTERY_PRIOR_WEIGHT:.0%} prior weight; others {BASE_PRIOR_WEIGHT:.0%}."
        ),
        "basePriorWeight": BASE_PRIOR_WEIGHT,
        "lotteryPriorWeight": LOTTERY_PRIOR_WEIGHT,
        "yearsCovered": drafts["yearsCovered"],
        "nMatchedToNba": len(matched),
        "byPick": [by_pick[i] for i in range(1, 61)],
        "byBucketPosition": by_bucket_pos,
        "byPosition": by_pos,
        "currentMockApplied": {
            "source": espn.get("source"),
            "asOf": espn.get("asOf"),
            "picks": applied,
        },
    }

    (SCRAPED / "official_pick_priors.json").write_text(json.dumps(payload, indent=2))
    # Slim for the app
    slim = {
        "method": payload["method"],
        "basePriorWeight": BASE_PRIOR_WEIGHT,
        "lotteryPriorWeight": LOTTERY_PRIOR_WEIGHT,
        "byPick": [
            {
                "pick": s["pick"],
                "sampleSize": s["sampleSize"],
                **{k: s[k] for k in STAT_KEYS},
            }
            for s in payload["byPick"]
        ],
        "byBucketPosition": {
            k: {
                "pickBucket": v["pickBucket"],
                "positionGroup": v["positionGroup"],
                "sampleSize": v["sampleSize"],
                **{stat: v[stat] for stat in STAT_KEYS},
            }
            for k, v in by_bucket_pos.items()
        },
        "byPosition": {
            k: {
                "positionGroup": v["positionGroup"],
                "sampleSize": v["sampleSize"],
                **{stat: v[stat] for stat in STAT_KEYS},
            }
            for k, v in by_pos.items()
        },
        "currentMockApplied": payload["currentMockApplied"],
    }
    (SRC / "official_pick_priors.json").write_text(json.dumps(slim))
    print("Wrote official_pick_priors.json")
    for p in (1, 5, 15):
        print("overall", p, {k: by_pick[p][k]["mean"] for k in ("MPG", "PPG", "RPG", "APG")})


if __name__ == "__main__":
    main()
