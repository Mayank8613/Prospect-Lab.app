#!/usr/bin/env python3
"""Join historical mock picks to rookie NBA stats and average by mock slot 1–60."""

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
SRC_DATA = ROOT / "src" / "data"

STAT_KEYS = ["MPG", "PPG", "RPG", "APG", "SPG", "BPG", "TOPG", "GP"]


def normalize_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", str(name))
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower()
    s = s.replace(".", "").replace("'", "").replace("'", "")
    s = re.sub(r"\b(jr|sr|iii|ii|iv)\b", "", s)
    s = re.sub(r"[^a-z0-9\s-]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    # common mock typos / nicknames
    aliases = {
        "dwayne wade": "dwyane wade",
        "ron artest": "metta world peace",
        "jonathan bender": "jonathan bender",
        "tj ford": "t j ford",
        "t j ford": "tj ford",
        "pj tucker": "p j tucker",
        "cj mccollum": "c j mccollum",
        "aj green": "a j green",
        "aj griffin": "a j griffin",
        "jj redick": "j j redick",
        "og anunoby": "o g anunoby",
    }
    return aliases.get(s, s)


def name_keys(name: str) -> set[str]:
    n = normalize_name(name)
    parts = n.split()
    keys = {n}
    if len(parts) >= 2:
        keys.add(f"{parts[0]} {parts[-1]}")
        keys.add(f"{parts[0][0]} {parts[-1]}")
        # hyphenated last names
        keys.add(f"{parts[0]} {parts[-1].replace('-', ' ')}")
    return {k for k in keys if k}


def load_nba_seasons() -> pd.DataFrame:
    nba = pd.read_csv(RAW / "nba_stats_all_years.csv", low_memory=False)
    recent = SCRAPED / "nba_stats_2025_2027.csv"
    if recent.exists():
        extra = pd.read_csv(recent, low_memory=False)
        nba = pd.concat([nba, extra], ignore_index=True)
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
    """Match mocked player to NBA season ending draft_year+1 (rookie year)."""
    # 2026 draft class is still college/pro-in-progress — exclude from historical priors.
    if draft_year >= 2026:
        return None

    keys = name_keys(player)
    cand_names: set[str] = set()
    for k in keys:
        for row in by_norm.get(k, []):
            cand_names.add(str(row["Player"]))
    if not cand_names:
        parts = normalize_name(player).split()
        if len(parts) >= 2:
            last, initial = parts[-1], parts[0][0]
            for norm, rows in by_norm.items():
                rp = norm.split()
                if len(rp) >= 2 and rp[-1] == last and rp[0].startswith(initial):
                    for row in rows:
                        cand_names.add(str(row["Player"]))
    if not cand_names:
        return None

    target_year = draft_year + 1  # season-ending year after draft
    pool = seasons[seasons["Player"].isin(cand_names)].copy()
    if pool.empty:
        return None

    # Prefer exact rookie season; else earliest season within +0..+2 of target.
    exact = pool[(pool["Year"] == target_year) & (pool["GP"] >= 5)]
    if not exact.empty:
        row = exact.sort_values("GP", ascending=False).iloc[0]
    else:
        window = pool[(pool["Year"] >= target_year) & (pool["Year"] <= target_year + 2) & (pool["GP"] >= 5)]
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


def mean_ci(values: list[float], z: float = 1.28) -> dict:
    """Mean with short (~80%) CI via SEM."""
    arr = np.asarray(values, dtype=float)
    arr = arr[~np.isnan(arr)]
    n = int(len(arr))
    if n == 0:
        return {"mean": None, "low": None, "high": None, "n": 0, "std": None, "sem": None}
    mean = float(arr.mean())
    std = float(arr.std(ddof=1)) if n > 1 else 0.0
    sem = std / math.sqrt(n) if n > 0 else 0.0
    # Short interval: ~80% normal CI (z=1.28). Floor width lightly for tiny n.
    half = z * sem if n > 1 else max(0.75, 0.15 * abs(mean))
    return {
        "mean": round(mean, 2),
        "low": round(max(0.0, mean - half), 2),
        "high": round(mean + half, 2),
        "n": n,
        "std": round(std, 2),
        "sem": round(sem, 3),
    }


def smooth_pick_series(pick_stats: dict[int, dict], key: str = "MPG") -> None:
    """Fill missing late picks by local neighbor average when n is tiny."""
    for pick in range(1, 61):
        slot = pick_stats[pick]
        if slot[key]["n"] >= 3:
            continue
        neighbors = []
        for d in range(1, 4):
            for p in (pick - d, pick + d):
                if 1 <= p <= 60 and pick_stats[p][key]["n"] >= 3:
                    neighbors.append(pick_stats[p][key]["mean"])
        if neighbors and slot[key]["mean"] is None:
            m = float(np.mean(neighbors))
            slot[key] = {
                "mean": round(m, 2),
                "low": round(max(0.0, m - 1.5), 2),
                "high": round(m + 1.5, 2),
                "n": 0,
                "std": None,
                "sem": None,
                "smoothed": True,
            }


def main() -> None:
    mocks = json.loads((SCRAPED / "tdr_mock_drafts_2003_2026.json").read_text())
    picks = mocks["picks"]
    seasons = load_nba_seasons()
    by_norm: dict[str, list] = defaultdict(list)
    # Index unique player seasons by normalized name (one representative row each).
    for player, group in seasons.groupby("Player"):
        rep = group.sort_values("Year").iloc[0]
        for k in name_keys(str(player)):
            by_norm[k].append(rep)

    matched_rows = []
    unmatched = []
    for p in picks:
        hit = match_rookie(p["player"], p["draftYear"], seasons, by_norm)
        row = {
            "draftYear": p["draftYear"],
            "mockPick": p["mockPick"],
            "mockPlayer": p["player"],
            "school": p.get("school"),
        }
        if hit:
            row.update(hit)
            matched_rows.append(row)
        else:
            unmatched.append(row)

    print(f"Matched {len(matched_rows)} / {len(picks)} mock picks to NBA rookies")
    print(f"Unmatched sample: {[u['mockPlayer'] for u in unmatched[:12]]}")

    by_pick: dict[int, dict] = {}
    for pick in range(1, 61):
        subset = [r for r in matched_rows if r["mockPick"] == pick]
        slot = {"mockPick": pick, "sampleSize": len(subset), "players": []}
        for key in STAT_KEYS:
            vals = [float(r[key]) for r in subset if key in r and r[key] is not None]
            slot[key] = mean_ci(vals)
        # keep a few example names for transparency
        slot["players"] = [
            {
                "mockPlayer": r["mockPlayer"],
                "matchedPlayer": r.get("matchedPlayer"),
                "draftYear": r["draftYear"],
                "nbaYear": r.get("nbaYear"),
                "MPG": round(r["MPG"], 1),
                "PPG": round(r["PPG"], 1),
            }
            for r in sorted(subset, key=lambda x: x["draftYear"])[-8:]
        ]
        by_pick[pick] = slot

    for key in STAT_KEYS:
        smooth_pick_series(by_pick, key)

    # Build current ESPN 2027 mock applications at 35% blend metadata
    espn = json.loads((SCRAPED / "espn_2027_mock_draft.json").read_text())
    DRAFT_WEIGHT = 0.35
    applied = []
    for pick_row in espn["picks"]:
        pick = int(pick_row["pick"])
        prior = by_pick[pick]
        applied.append(
            {
                "pick": pick,
                "player": pick_row["player"],
                "position": pick_row.get("position"),
                "school": pick_row.get("school"),
                "classYear": pick_row.get("classYear"),
                "priorWeight": DRAFT_WEIGHT,
                "statsModelWeight": round(1 - DRAFT_WEIGHT, 2),
                "prior": {
                    "MPG": prior["MPG"],
                    "PPG": prior["PPG"],
                    "RPG": prior["RPG"],
                    "APG": prior["APG"],
                    "SPG": prior["SPG"],
                    "BPG": prior["BPG"],
                    "TOPG": prior["TOPG"],
                    "GP": prior["GP"],
                },
            }
        )

    payload = {
        "source": mocks["source"],
        "method": (
            "For each Matthew Maurer mock pick 2003–2026, match the mocked player to their "
            "first NBA season (season-ending year ≈ draftYear+1) and average counting stats "
            "by mock slot #1–#60. MPG uses the slot mean with an ~80% SEM confidence interval."
        ),
        "draftPriorWeight": DRAFT_WEIGHT,
        "yearsCovered": mocks["yearsCovered"],
        "nMockPickRows": mocks["nPicks"],
        "nMatchedToNba": len(matched_rows),
        "nUnmatched": len(unmatched),
        "byPick": [by_pick[i] for i in range(1, 61)],
        "currentMockApplied": {
            "source": espn.get("source"),
            "asOf": espn.get("asOf"),
            "author": espn.get("author"),
            "picks": applied,
        },
        "matchDiagnostics": {
            "unmatchedSample": unmatched[:40],
        },
    }

    out = SCRAPED / "mock_pick_priors.json"
    out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    src_out = SRC_DATA / "mock_pick_priors.json"
    src_out.write_text(json.dumps(payload), encoding="utf-8")

    # Quick sanity print
    for p in (1, 5, 15, 30, 60):
        m = by_pick[p]["MPG"]
        print(f"Pick {p:2d}: MPG {m['mean']} [{m['low']}-{m['high']}] n={m['n']}  PPG={by_pick[p]['PPG']['mean']}")

    print(f"Wrote {out}")
    print(f"Wrote {src_out}")


if __name__ == "__main__":
    main()
