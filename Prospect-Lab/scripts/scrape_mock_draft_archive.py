#!/usr/bin/env python3
"""Scrape Matthew Maurer / The Draft Review mock drafts (2003–2026)."""

from __future__ import annotations

import json
import re
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "raw" / "scraped"
OUT_DIR.mkdir(parents=True, exist_ok=True)

BASE = "https://www.thedraftreview.com"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)


def fetch(url: str) -> str:
    req = Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": "https://www.google.com/",
        },
    )
    with urlopen(req, timeout=60) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def archive_links() -> list[tuple[int, str]]:
    links: set[tuple[int, str]] = set()
    for start in (0, 10, 20, 30):
        url = f"{BASE}/mock-draft-archive" if start == 0 else f"{BASE}/mock-draft-archive?start={start}"
        html = fetch(url)
        for path in re.findall(r'href="(/mock-draft-archive/[^"?]+)"', html):
            years = [int(y) for y in re.findall(r"(20\d{2}|19\d{2})", path)]
            year = next((y for y in years if 2003 <= y <= 2026), None)
            if year is None and path.rstrip("/").endswith("/2013"):
                year = 2013
            if year is not None:
                links.add((year, path))
        time.sleep(0.35)
    return sorted(links)


class TableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_table = False
        self.in_row = False
        self.in_cell = False
        self.tables: list[list[list[str]]] = []
        self.current_table: list[list[str]] = []
        self.current_row: list[str] = []
        self.cell_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "table":
            self.in_table = True
            self.current_table = []
        elif self.in_table and tag == "tr":
            self.in_row = True
            self.current_row = []
        elif self.in_row and tag in {"td", "th"}:
            self.in_cell = True
            self.cell_parts = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "table" and self.in_table:
            self.in_table = False
            if self.current_table:
                self.tables.append(self.current_table)
        elif tag == "tr" and self.in_row:
            self.in_row = False
            if any(c.strip() for c in self.current_row):
                self.current_table.append(self.current_row)
        elif tag in {"td", "th"} and self.in_cell:
            self.in_cell = False
            self.current_row.append(re.sub(r"\s+", " ", "".join(self.cell_parts)).strip())

    def handle_data(self, data: str) -> None:
        if self.in_cell:
            self.cell_parts.append(data)


def parse_picks(html: str, draft_year: int) -> list[dict]:
    parser = TableParser()
    parser.feed(html)
    best: list[dict] = []
    for table in parser.tables:
        if not table:
            continue
        header = [c.lower() for c in table[0]]
        # Prefer tables that look like mock boards.
        joined = " ".join(header)
        if "pick" not in joined and "order" not in joined and "player" not in joined:
            # Still try first data-looking table
            pass
        rows = table[1:] if any("order" in h or "pick" in h or "team" in h for h in header) else table
        picks: list[dict] = []
        for row in rows:
            if len(row) < 3:
                continue
            order_raw = row[0].strip().rstrip(".")
            if not re.fullmatch(r"\d{1,2}", order_raw):
                continue
            pick_n = int(order_raw)
            if not 1 <= pick_n <= 60:
                continue
            # Common layout: Order | Team | Pick(player) | Ht | Wt | Pos | College | Year
            team = row[1] if len(row) > 1 else ""
            player = row[2] if len(row) > 2 else ""
            # Sometimes player is in col1 if team missing
            if player.lower() in {"", "team", "pick"}:
                continue
            pos = row[5] if len(row) > 5 else ""
            college = row[6] if len(row) > 6 else ""
            class_year = row[7] if len(row) > 7 else ""
            # Guard against swapped columns (player looks like a height)
            if re.fullmatch(r"\d-\d{1,2}", player):
                continue
            picks.append(
                {
                    "draftYear": draft_year,
                    "mockPick": pick_n,
                    "team": team,
                    "player": player,
                    "position": pos,
                    "school": college,
                    "classYear": class_year,
                }
            )
        if len(picks) > len(best):
            best = picks
    # Deduplicate by pick keeping first
    seen: set[int] = set()
    out: list[dict] = []
    for p in best:
        if p["mockPick"] in seen:
            continue
        seen.add(p["mockPick"])
        out.append(p)
    return sorted(out, key=lambda x: x["mockPick"])


def main() -> None:
    links = archive_links()
    print(f"Found {len(links)} mock drafts from archive")
    all_picks: list[dict] = []
    by_year: dict[str, object] = {
        "source": f"{BASE}/mock-draft-archive",
        "years": {},
    }
    for year, path in links:
        url = f"{BASE}{path}"
        print(f"Scraping {year}: {url}")
        html = fetch(url)
        picks = parse_picks(html, year)
        print(f"  → {len(picks)} picks")
        if len(picks) < 20:
            # Save HTML for debugging thin parses
            (OUT_DIR / f"tdr_mock_{year}.html").write_text(html, encoding="utf-8")
        by_year["years"][str(year)] = {
            "url": url,
            "pickCount": len(picks),
            "picks": picks,
        }
        all_picks.extend(picks)
        time.sleep(0.45)

    flat_path = OUT_DIR / "tdr_mock_drafts_2003_2026.json"
    flat_path.write_text(
        json.dumps(
            {
                "source": f"{BASE}/mock-draft-archive",
                "yearsCovered": sorted({p["draftYear"] for p in all_picks}),
                "nPicks": len(all_picks),
                "picks": all_picks,
                "byYear": by_year["years"],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Wrote {flat_path} ({len(all_picks)} pick rows)")


if __name__ == "__main__":
    main()
