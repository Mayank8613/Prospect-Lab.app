#!/usr/bin/env python3
"""
Scrape recent NCAA + NBA season totals into RealGM-compatible columns.

NCAA: ESPN public statistics API (RealGM blocked by Cloudflare here).
NBA: Basketball-Reference league totals pages.
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import pandas as pd
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "raw" / "scraped"

HEADER = [
    "Rank",
    "Player",
    "Team",
    "GP",
    "Min",
    "PTS",
    "FGM",
    "FGA",
    "FG%",
    "3PM",
    "3PA",
    "3P%",
    "FTM",
    "FTA",
    "FT%",
    "OFF",
    "DEF",
    "TRB",
    "AST",
    "TO",
    "STL",
    "BLK",
    "PF",
    "Year",
]

UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


class Fetcher:
    def __init__(self, delay: float = 0.15):
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})
        self.delay = delay
        self._last = 0.0

    def get(self, url: str, params: dict | None = None, retries: int = 5) -> requests.Response:
        for attempt in range(retries):
            wait = self.delay - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            resp = self.session.get(url, params=params, timeout=60)
            self._last = time.time()
            if resp.status_code == 200:
                return resp
            if resp.status_code in {429, 500, 502, 503, 504}:
                time.sleep(1.2 * (attempt + 1))
                continue
            resp.raise_for_status()
        resp.raise_for_status()
        return resp


def _cat_map(payload_categories: list[dict], athlete_categories: list[dict]) -> dict[str, float]:
    out: dict[str, float] = {}
    meta = {c["name"]: c for c in payload_categories}
    for cat in athlete_categories:
        names = meta.get(cat["name"], {}).get("names", [])
        values = cat.get("values") or []
        for name, value in zip(names, values):
            try:
                out[name] = float(value)
            except (TypeError, ValueError):
                continue
    return out


def scrape_ncaa_espn(fetcher: Fetcher, year: int, min_gp: int = 5) -> pd.DataFrame:
    base = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/statistics/byathlete"
    first = fetcher.get(
        base,
        params={
            "region": "us",
            "lang": "en",
            "contentorigin": "espn",
            "season": year,
            "sort": "offensive.avgPoints:desc",
            "limit": 100,
            "page": 1,
        },
    ).json()
    pages = int(first["pagination"]["pages"])
    categories_meta = first["categories"]
    rows: list[dict] = []

    def consume(payload: dict) -> None:
        for item in payload.get("athletes", []):
            athlete = item.get("athlete") or {}
            teams = athlete.get("teams") or item.get("team") or []
            team = teams[0] if teams else {}
            stats = _cat_map(categories_meta, item.get("categories") or [])
            gp = stats.get("gamesPlayed", 0)
            if gp < min_gp:
                continue
            trb = stats.get("rebounds", 0.0)
            # ESPN does not split ORB/DRB here; approximate for schema compatibility.
            off = round(trb * 0.3, 1)
            deff = round(trb * 0.7, 1)
            fg_pct = stats.get("fieldGoalPct")
            tp_pct = stats.get("threePointFieldGoalPct")
            ft_pct = stats.get("freeThrowPct")
            rows.append(
                {
                    "Rank": "",
                    "Player": athlete.get("displayName", ""),
                    "Team": team.get("abbreviation") or team.get("shortDisplayName") or "",
                    "GP": int(gp),
                    "Min": stats.get("minutes", ""),
                    "PTS": stats.get("points", ""),
                    "FGM": stats.get("fieldGoalsMade", ""),
                    "FGA": stats.get("fieldGoalsAttempted", ""),
                    "FG%": round(fg_pct / 100, 3) if fg_pct and fg_pct > 1.5 else fg_pct,
                    "3PM": stats.get("threePointFieldGoalsMade", ""),
                    "3PA": stats.get("threePointFieldGoalsAttempted", ""),
                    "3P%": round(tp_pct / 100, 3) if tp_pct and tp_pct > 1.5 else tp_pct,
                    "FTM": stats.get("freeThrowsMade", ""),
                    "FTA": stats.get("freeThrowsAttempted", ""),
                    "FT%": round(ft_pct / 100, 3) if ft_pct and ft_pct > 1.5 else ft_pct,
                    "OFF": off,
                    "DEF": deff,
                    "TRB": trb,
                    "AST": stats.get("assists", ""),
                    "TO": stats.get("turnovers", ""),
                    "STL": stats.get("steals", ""),
                    "BLK": stats.get("blocks", ""),
                    "PF": stats.get("fouls", ""),
                    "Year": year,
                }
            )

    consume(first)
    print(f"NCAA {year}: page 1/{pages}, rows {len(rows)}")
    for page in range(2, pages + 1):
        payload = fetcher.get(
            base,
            params={
                "region": "us",
                "lang": "en",
                "contentorigin": "espn",
                "season": year,
                "sort": "offensive.avgPoints:desc",
                "limit": 100,
                "page": page,
            },
        ).json()
        consume(payload)
        if page % 20 == 0 or page == pages:
            print(f"NCAA {year}: page {page}/{pages}, rows {len(rows)}")

    df = pd.DataFrame(rows, columns=HEADER)
    if not df.empty:
        df["Rank"] = range(1, len(df) + 1)
    return df


def scrape_nba_year(fetcher: Fetcher, year: int) -> pd.DataFrame:
    url = f"https://www.basketball-reference.com/leagues/NBA_{year}_totals.html"
    html = fetcher.get(url).text
    soup = BeautifulSoup(html, "lxml")
    table = soup.select_one("table#totals_stats")
    rows_out = []
    for row in table.select("tbody tr"):
        if "thead" in (row.get("class") or []):
            continue
        name_cell = row.select_one('[data-stat="name_display"]') or row.select_one(
            '[data-stat="player"]'
        )
        if not name_cell:
            continue
        player = name_cell.get_text(strip=True)
        if not player or player == "Player":
            continue

        def stat(key: str, default=""):
            el = row.select_one(f'[data-stat="{key}"]')
            return el.get_text(strip=True) if el else default

        rows_out.append(
            {
                "Rank": "",
                "Player": player,
                "Team": stat("team_name_abbr") or stat("team_id"),
                "GP": stat("games") or stat("g"),
                "Min": stat("mp"),
                "PTS": stat("pts"),
                "FGM": stat("fg"),
                "FGA": stat("fga"),
                "FG%": stat("fg_pct"),
                "3PM": stat("fg3"),
                "3PA": stat("fg3a"),
                "3P%": stat("fg3_pct"),
                "FTM": stat("ft"),
                "FTA": stat("fta"),
                "FT%": stat("ft_pct"),
                "OFF": stat("orb"),
                "DEF": stat("drb"),
                "TRB": stat("trb"),
                "AST": stat("ast"),
                "TO": stat("tov"),
                "STL": stat("stl"),
                "BLK": stat("blk"),
                "PF": stat("pf"),
                "Year": year,
            }
        )
    df = pd.DataFrame(rows_out, columns=HEADER)
    if not df.empty:
        df["Rank"] = range(1, len(df) + 1)
    print(f"NBA {year}: {len(df)} rows")
    return df


def merge_into_master(existing_path: Path, new_df: pd.DataFrame) -> pd.DataFrame:
    old = pd.read_csv(existing_path, low_memory=False)
    years = sorted(new_df["Year"].dropna().unique().tolist())
    kept = old[~old["Year"].isin(years)].copy()
    for c in new_df.columns:
        if c not in kept.columns:
            kept[c] = pd.NA
    for c in kept.columns:
        if c not in new_df.columns:
            new_df[c] = pd.NA
    cols = list(new_df.columns)
    return pd.concat([kept[cols], new_df[cols]], ignore_index=True)


def rebuild_combined(ncaa: pd.DataFrame, nba: pd.DataFrame) -> pd.DataFrame:
    ncaa = ncaa.copy()
    nba = nba.copy()
    ncaa["Source"] = "NCAA"
    nba["Source"] = "NBA"
    ncaa["NCAA_Count"] = ncaa.groupby("Player")["Player"].transform("count")
    nba["NCAA_Count"] = pd.NA

    def add_per_game(df: pd.DataFrame) -> pd.DataFrame:
        out = df.copy()
        gp = pd.to_numeric(
            out["GP"].astype(str).str.replace(",", "", regex=False), errors="coerce"
        ).replace(0, pd.NA)
        for col, pg in [
            ("PTS", "PTS_PerGame"),
            ("FGM", "FGM_PerGame"),
            ("FGA", "FGA_PerGame"),
            ("3PM", "3PM_PerGame"),
            ("3PA", "3PA_PerGame"),
            ("FTM", "FTM_PerGame"),
            ("FTA", "FTA_PerGame"),
            ("OFF", "OFF_PerGame"),
            ("DEF", "DEF_PerGame"),
            ("TRB", "TRB_PerGame"),
            ("AST", "AST_PerGame"),
            ("TO", "TO_PerGame"),
            ("STL", "STL_PerGame"),
            ("BLK", "BLK_PerGame"),
            ("PF", "PF_PerGame"),
        ]:
            vals = pd.to_numeric(
                out[col].astype(str).str.replace(",", "", regex=False), errors="coerce"
            )
            out[pg] = (vals / gp).round(1)
        return out

    ncaa = add_per_game(ncaa)
    nba = add_per_game(nba)
    cols = sorted(set(ncaa.columns) | set(nba.columns))
    return pd.concat([ncaa.reindex(columns=cols), nba.reindex(columns=cols)], ignore_index=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ncaa-years", default="2025,2026,2027")
    parser.add_argument("--nba-years", default="2025,2026,2027")
    parser.add_argument("--delay", type=float, default=0.12)
    parser.add_argument("--min-gp", type=int, default=5)
    args = parser.parse_args()

    ncaa_years = [int(x) for x in args.ncaa_years.split(",") if x.strip()]
    nba_years = [int(x) for x in args.nba_years.split(",") if x.strip()]
    OUT.mkdir(parents=True, exist_ok=True)
    fetcher = Fetcher(delay=args.delay)

    ncaa_parts = [scrape_ncaa_espn(fetcher, y, min_gp=args.min_gp) for y in ncaa_years]
    ncaa_df = pd.concat(ncaa_parts, ignore_index=True)
    if not ncaa_df.empty:
        ncaa_df["Rank"] = range(1, len(ncaa_df) + 1)
    ncaa_path = OUT / "ncaa_stats_2025_2027.csv"
    ncaa_df.to_csv(ncaa_path, index=False)
    print("wrote", ncaa_path, len(ncaa_df))

    nba_parts = [scrape_nba_year(fetcher, y) for y in nba_years]
    nba_df = pd.concat(nba_parts, ignore_index=True)
    if not nba_df.empty:
        nba_df["Rank"] = range(1, len(nba_df) + 1)
    nba_path = OUT / "nba_stats_2025_2027.csv"
    nba_df.to_csv(nba_path, index=False)
    print("wrote", nba_path, len(nba_df))

    ncaa_master = merge_into_master(RAW / "ncaa_stats_all_years.csv", ncaa_df)
    ncaa_master["NCAA_Count"] = ncaa_master.groupby("Player")["Player"].transform("count")
    ncaa_master.to_csv(RAW / "ncaa_stats_all_years.csv", index=False)
    print(
        "updated ncaa_stats_all_years",
        int(ncaa_master["Year"].min()),
        int(ncaa_master["Year"].max()),
        len(ncaa_master),
    )

    nba_master = merge_into_master(RAW / "nba_stats_all_years.csv", nba_df)
    nba_master.to_csv(RAW / "nba_stats_all_years.csv", index=False)
    print(
        "updated nba_stats_all_years",
        int(nba_master["Year"].min()),
        int(nba_master["Year"].max()),
        len(nba_master),
    )

    combined = rebuild_combined(ncaa_master, nba_master)
    combined.to_csv(RAW / "combined_stats_all_years.csv", index=False)
    print("updated combined_stats_all_years", len(combined))


if __name__ == "__main__":
    main()
