#!/usr/bin/env python3
"""Scrape official NBA draft results (2003–2025) from Basketball-Reference."""

from __future__ import annotations

import json
import re
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "scraped"
OUT.mkdir(parents=True, exist_ok=True)

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"


class TableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_table = False
        self.in_row = False
        self.in_cell = False
        self.tables: list[list[list[str]]] = []
        self.current: list[list[str]] = []
        self.row: list[str] = []
        self.cell: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        ad = dict(attrs)
        if tag == "table" and ad.get("id") == "stats":
            self.in_table = True
            self.current = []
        elif self.in_table and tag == "tr":
            self.in_row = True
            self.row = []
        elif self.in_row and tag in {"td", "th"}:
            self.in_cell = True
            self.cell = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "table" and self.in_table:
            self.in_table = False
            if self.current:
                self.tables.append(self.current)
        elif tag == "tr" and self.in_row:
            self.in_row = False
            if any(c.strip() for c in self.row):
                self.current.append(self.row)
        elif tag in {"td", "th"} and self.in_cell:
            self.in_cell = False
            self.row.append(re.sub(r"\s+", " ", "".join(self.cell)).strip())

    def handle_data(self, data: str) -> None:
        if self.in_cell:
            self.cell.append(data)


def fetch(url: str) -> str:
    req = Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
    with urlopen(req, timeout=60) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def parse_draft(html: str, year: int) -> list[dict]:
    html = html.replace("<!--", "").replace("-->", "")
    parser = TableParser()
    parser.feed(html)
    if not parser.tables:
        return []
    table = parser.tables[0]
    # Find header row with Pk / Player
    header_idx = 0
    for i, row in enumerate(table[:5]):
        joined = " ".join(row).lower()
        if "player" in joined and ("pk" in joined or "pick" in joined):
            header_idx = i
            break
    header = [c.lower() for c in table[header_idx]]
    try:
        pk_i = next(i for i, h in enumerate(header) if h in {"pk", "pick"})
        player_i = header.index("player")
    except StopIteration:
        return []
    college_i = next((i for i, h in enumerate(header) if "college" in h), None)

    picks: list[dict] = []
    for row in table[header_idx + 1 :]:
        if len(row) <= max(pk_i, player_i):
            continue
        pk_raw = row[pk_i].strip()
        if not re.fullmatch(r"\d{1,2}", pk_raw):
            continue
        pick = int(pk_raw)
        if not 1 <= pick <= 60:
            continue
        player = row[player_i].strip()
        if not player or player.lower() == "player":
            continue
        college = row[college_i].strip() if college_i is not None and len(row) > college_i else ""
        picks.append(
            {
                "draftYear": year,
                "pick": pick,
                "player": player,
                "college": college,
            }
        )
    # dedupe by pick
    seen: set[int] = set()
    out: list[dict] = []
    for p in picks:
        if p["pick"] in seen:
            continue
        seen.add(p["pick"])
        out.append(p)
    return sorted(out, key=lambda x: x["pick"])


def main() -> None:
    all_picks: list[dict] = []
    by_year: dict[str, object] = {}
    for year in range(2003, 2026):
        url = f"https://www.basketball-reference.com/draft/NBA_{year}.html"
        print(f"Scraping {year}…")
        try:
            html = fetch(url)
            picks = parse_draft(html, year)
        except Exception as exc:  # noqa: BLE001
            print(f"  failed: {exc}")
            picks = []
        print(f"  → {len(picks)} picks")
        by_year[str(year)] = {"url": url, "pickCount": len(picks), "picks": picks}
        all_picks.extend(picks)
        time.sleep(0.7)

    payload = {
        "source": "https://www.basketball-reference.com/draft/",
        "yearsCovered": sorted({p["draftYear"] for p in all_picks}),
        "nPicks": len(all_picks),
        "picks": all_picks,
        "byYear": by_year,
    }
    path = OUT / "official_nba_drafts_2003_2025.json"
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {path} ({len(all_picks)} rows)")


if __name__ == "__main__":
    main()
