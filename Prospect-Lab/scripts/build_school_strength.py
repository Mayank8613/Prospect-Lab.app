#!/usr/bin/env python3
"""Build college NBA-pipeline strength from historical NCAA→NBA alumni counts."""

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
PROCESSED = ROOT / "data" / "processed"
SRC_DATA = ROOT / "src" / "data"
SCRAPED = RAW / "scraped"

# Alias messy ESPN / historical team codes onto a canonical key used in the catalog.
TEAM_ALIASES = {
    "ALBNY": "UALB",
    "ALB": "UALB",
    "ALBANY": "UALB",
    "CALBU": "CALB",
    "UCONN": "UConn",
    "CONN": "UConn",
    "STJOH": "STJ",
    "SJSU": "SJSU",
    "NCA": "UNC",
    "NOCAR": "UNC",
    "KENT": "UK",
    "KENTY": "UK",
}


def normalize_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", str(name))
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace(".", "").replace("'", "").replace("'", "")
    s = re.sub(r"\b(jr|sr|iii|ii|iv)\b", "", s)
    s = re.sub(r"[^a-z0-9\s-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def canon_team(team: str) -> str:
    t = str(team).strip()
    return TEAM_ALIASES.get(t.upper(), TEAM_ALIASES.get(t, t))


def strength_multiplier(alumni: int, max_alumni: int) -> float:
    """
    Map alumni count → forecast multiplier.
    0 pipeline schools get a clear haircut; blue bloods get a modest boost.
    Range ≈ 0.68 – 1.18 (decent-sized effect without nuking the box score).
    """
    if max_alumni <= 0:
        return 1.0
    # log scale so Duke(40) isn't 40× Albany(0)
    score = math.log1p(alumni) / math.log1p(max_alumni)
    return round(0.68 + 0.50 * score, 4)


def tier_label(alumni: int) -> str:
    if alumni <= 0:
        return "no NBA pipeline"
    if alumni <= 2:
        return "rare NBA pipeline"
    if alumni <= 5:
        return "limited NBA pipeline"
    if alumni <= 12:
        return "solid NBA pipeline"
    if alumni <= 25:
        return "strong NBA pipeline"
    return "elite NBA pipeline"


def main() -> None:
    train = pd.read_csv(PROCESSED / "ncaa_to_nba_training.csv")
    train["Team_NCAA"] = train["Team_NCAA"].map(canon_team)
    # Confirmed transitions in our panel.
    from_train = train.groupby("Team_NCAA")["Player"].nunique().to_dict()

    # Broader: any NCAA player whose name also appears in NBA season totals,
    # credited to their most recent NCAA team.
    ncaa = pd.read_csv(RAW / "ncaa_stats_all_years.csv", usecols=["Player", "Team", "Year"])
    nba = pd.read_csv(RAW / "nba_stats_all_years.csv", usecols=["Player"])
    recent_nba = SCRAPED / "nba_stats_2025_2027.csv"
    if recent_nba.exists():
        nba = pd.concat([nba, pd.read_csv(recent_nba, usecols=["Player"])], ignore_index=True)

    nba_names = {normalize_name(p) for p in nba["Player"].dropna().unique()}
    ncaa = ncaa.dropna(subset=["Player", "Team"]).copy()
    ncaa["Team"] = ncaa["Team"].map(canon_team)
    ncaa["norm"] = ncaa["Player"].map(normalize_name)
    ncaa = ncaa[ncaa["norm"].isin(nba_names)]
    latest = ncaa.sort_values(["norm", "Year"]).groupby("norm", as_index=False).tail(1)
    from_overlap: dict[str, set[str]] = defaultdict(set)
    for _, row in latest.iterrows():
        from_overlap[str(row["Team"])].add(str(row["norm"]))

    # Merge: take max(train unique, overlap unique) per school so sparse codes still count.
    all_teams = set(from_train) | set(from_overlap)
    # Also include every team currently in the prospect catalog space.
    ncaa_all = pd.read_csv(RAW / "ncaa_stats_all_years.csv", usecols=["Team"])
    all_teams |= {canon_team(t) for t in ncaa_all["Team"].dropna().unique()}

    schools = []
    for team in sorted(all_teams):
        train_n = int(from_train.get(team, 0))
        overlap_n = int(len(from_overlap.get(team, set())))
        alumni = max(train_n, overlap_n)
        schools.append(
            {
                "team": team,
                "alumniTrain": train_n,
                "alumniNameOverlap": overlap_n,
                "alumni": alumni,
            }
        )

    max_alumni = max((s["alumni"] for s in schools), default=1)
    for s in schools:
        s["multiplier"] = strength_multiplier(s["alumni"], max_alumni)
        s["tier"] = tier_label(s["alumni"])
        s["strengthScore"] = round(
            100 * math.log1p(s["alumni"]) / math.log1p(max_alumni), 1
        )

    schools.sort(key=lambda x: (-x["alumni"], x["team"]))
    by_team = {s["team"]: s for s in schools}

    payload = {
        "method": (
            "School strength = count of historical NCAA→NBA alumni attributed to each "
            "college code (training transitions + name-overlap of NCAA/NBA panels). "
            "Forecast multiplier ranges ~0.68 (0 alumni) to ~1.18 (most productive factories)."
        ),
        "maxAlumni": max_alumni,
        "defaultMultiplier": strength_multiplier(0, max_alumni),
        "schools": schools,
        "byTeam": by_team,
    }

    PROCESSED.mkdir(parents=True, exist_ok=True)
    SCRAPED.mkdir(parents=True, exist_ok=True)
    SRC_DATA.mkdir(parents=True, exist_ok=True)
    (PROCESSED / "school_strength.json").write_text(json.dumps(payload, indent=2))
    (SCRAPED / "school_strength.json").write_text(json.dumps(payload, indent=2))
    # Slim app bundle: byTeam only
    slim = {
        "method": payload["method"],
        "maxAlumni": max_alumni,
        "defaultMultiplier": payload["defaultMultiplier"],
        "byTeam": {
            k: {
                "alumni": v["alumni"],
                "multiplier": v["multiplier"],
                "tier": v["tier"],
                "strengthScore": v["strengthScore"],
            }
            for k, v in by_team.items()
        },
    }
    (SRC_DATA / "school_strength.json").write_text(json.dumps(slim))

    print(f"schools: {len(schools)}  maxAlumni: {max_alumni}")
    for s in schools[:12]:
        print(f"  {s['team']:8s} alumni={s['alumni']:3d}  x{s['multiplier']:.3f}  {s['tier']}")
    for key in ("UALB", "ALBNY", "DUKE", "UK", "KU", "UNI"):
        s = by_team.get(key)
        print(f"check {key}: {s}")


if __name__ == "__main__":
    main()
