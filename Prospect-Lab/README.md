# Prospect Lab

**Prospect Lab** is an NCAA → NBA prospect forecasting product for scouts and fans. It extends a research workflow that scrapes college/pro season totals and models how college production translates to early NBA counting stats.

## What you can do

- **Prospect Lab** — search current college players (autocomplete) and project early-NBA PTS/REB/AST/…
- **Model Card** — walk-forward MAE/RMSE/R², baseline lift, feature importance
- **Approach** — paper → product narrative for portfolio/resume use

## Data

Season-total panel lives in `data/raw/` (historical RealGM scrape + ESPN/Basketball-Reference backfill for 2025–2027). Refresh recent seasons and retrain with:

```bash
pip install -r requirements.txt
python scripts/scrape_recent_seasons.py
python scripts/build_prospect_model.py
```

This writes:

- `data/processed/ncaa_to_nba_training.csv`
- `models/prospect_model.json` (also copied to `src/data/` for the app)
- evaluation + catalog files

Mock draft snapshot (ESPN Woo 2027): `data/raw/scraped/espn_2027_mock_draft.json`

Historical mock priors (The Draft Review / Matthew Maurer 2003–2026):

```bash
python scripts/scrape_mock_draft_archive.py
python scripts/build_mock_pick_priors.py
```

Historical mock scrapes feed research artifacts. Live forecasts use **official NBA draft picks (2003–2025)** averaged by pick slot and position group (guard/wing/big): PPG/MPG from the pick slot, REB/AST/BLK from the position bucket. ESPN 2027 mocked lottery prospects blend about **55% official prior + 45% Ridge**.

School competition / NBA-pipeline strength:

```bash
python scripts/build_school_strength.py
python scripts/build_prospect_model.py
```

Each college gets an alumni count (historical NCAA→NBA players). That enters the Ridge model as `SchoolNBAAlumni` and also applies a **×0.68–×1.18** multiplier so high usage at 0-pipeline schools (e.g. Albany) is discounted vs blue bloods.

## Stack

- Next.js + TypeScript + Tailwind + shadcn/ui
- Python (pandas / scikit-learn) for training
- In-app Ridge inference from exported model JSON

## Run locally

```bash
npm install
npm run dev
```

App defaults to port **4317**.

## API

| Endpoint | Description |
| --- | --- |
| `GET /api/prospects?q=` | Search college prospect catalog |
| `GET /api/forecast?player=&draftGap=` | NCAA→NBA projection |
| `POST /api/forecast` | Custom feature vector projection |
| `GET /api/backtest` | Model card metrics |

## Resume framing

> Built Prospect Lab, an NCAA→NBA prospect forecasting product on a multi-season scraped panel: walk-forward multi-output models, baseline comparisons, feature attributions, and a Next.js scout desk.
