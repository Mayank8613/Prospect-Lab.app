#!/usr/bin/env python3
"""Build NCAA → early-NBA prospect forecasting artifacts for Prospect Lab."""

from __future__ import annotations

import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.multioutput import MultiOutputRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# Empirically sticky NCAA→NBA signals — amplify after scaling so Ridge leans on them.
TRANSLATABLE_FEATURE_BOOST = {
    "AST_PerGame_NCAA": 1.85,
    "BLK_PerGame_NCAA": 1.75,
    "TO_PerGame_NCAA": 1.65,
}


class FeatureBoost(BaseEstimator, TransformerMixin):
    """Multiply selected standardized columns so Ridge puts more weight on them."""

    def __init__(self, feature_cols: list[str] | None = None, boosts: dict[str, float] | None = None):
        self.feature_cols = feature_cols or FEATURE_COLS
        self.boosts = boosts or TRANSLATABLE_FEATURE_BOOST

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        arr = np.asarray(X, dtype=float).copy()
        for name, factor in self.boosts.items():
            if name in self.feature_cols:
                arr[:, self.feature_cols.index(name)] *= float(factor)
        return arr

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
MODELS = ROOT / "models"

FEATURE_COLS = [
    "GP_NCAA",
    "Min_PerGame_NCAA",
    "PTS_PerGame_NCAA",
    "FGM_PerGame_NCAA",
    "FGA_PerGame_NCAA",
    "FG%_NCAA",
    "3PM_PerGame_NCAA",
    "3PA_PerGame_NCAA",
    "3P%_NCAA",
    "FTM_PerGame_NCAA",
    "FTA_PerGame_NCAA",
    "FT%_NCAA",
    "OFF_PerGame_NCAA",
    "DEF_PerGame_NCAA",
    "TRB_PerGame_NCAA",
    "AST_PerGame_NCAA",
    "TO_PerGame_NCAA",
    "STL_PerGame_NCAA",
    "BLK_PerGame_NCAA",
    "PF_PerGame_NCAA",
    "NCAA_Seasons",
    "DraftGap",
    "SchoolNBAAlumni",
]

TEAM_ALIASES = {
    "ALBNY": "UALB",
    "ALB": "UALB",
    "ALBANY": "UALB",
}


def canon_team(team: str) -> str:
    t = str(team).strip()
    return TEAM_ALIASES.get(t.upper(), TEAM_ALIASES.get(t, t))


def load_school_alumni() -> dict[str, int]:
    path = PROCESSED / "school_strength.json"
    if not path.exists():
        path = ROOT / "src" / "data" / "school_strength.json"
    if not path.exists():
        return {}
    payload = json.loads(path.read_text())
    by_team = payload.get("byTeam", {})
    return {k: int(v.get("alumni", 0)) for k, v in by_team.items()}


def attach_school_alumni(df: pd.DataFrame, team_col: str = "Team_NCAA") -> pd.DataFrame:
    alumni = load_school_alumni()
    out = df.copy()
    out[team_col] = out[team_col].map(canon_team)
    out["SchoolNBAAlumni"] = out[team_col].map(lambda t: float(alumni.get(str(t), 0)))
    return out

TARGET_COLS = [
    "Min_PerGame_NBA",
    "PTS_PerGame_NBA",
    "TRB_PerGame_NBA",
    "AST_PerGame_NBA",
    "STL_PerGame_NBA",
    "BLK_PerGame_NBA",
    "TO_PerGame_NBA",
    "FG%_NBA",
    "3P%_NBA",
    "FT%_NBA",
    "GP_NBA",
]

TARGET_LABELS = {
    "Min_PerGame_NBA": "Minutes",
    "PTS_PerGame_NBA": "Points",
    "TRB_PerGame_NBA": "Rebounds",
    "AST_PerGame_NBA": "Assists",
    "STL_PerGame_NBA": "Steals",
    "BLK_PerGame_NBA": "Blocks",
    "TO_PerGame_NBA": "Turnovers",
    "FG%_NBA": "Field goal %",
    "3P%_NBA": "Three-point %",
    "FT%_NBA": "Free throw %",
    "GP_NBA": "Games played",
}


def clean_frame(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    for c in out.columns:
        if c in {"Player", "Team", "Source"}:
            continue
        dtype = str(out[c].dtype)
        # pandas may use object, string, or plain "str" — all need comma stripping
        # before to_numeric (e.g. Min="3,402.0").
        if (
            out[c].dtype == object
            or dtype.startswith("string")
            or dtype == "str"
            or dtype.startswith("String")
        ):
            out[c] = (
                out[c]
                .astype(str)
                .str.replace(",", "", regex=False)
                .str.replace("%", "", regex=False)
                .replace({"nan": pd.NA, "None": pd.NA, "": pd.NA})
            )
        out[c] = pd.to_numeric(out[c], errors="coerce")
    return out


def per_game_from_season(df: pd.DataFrame, prefix: str = "") -> pd.DataFrame:
    out = df.copy()
    gp = pd.to_numeric(out["GP"], errors="coerce").replace(0, np.nan)
    for col in [
        "Min",
        "PTS",
        "FGM",
        "FGA",
        "3PM",
        "3PA",
        "FTM",
        "FTA",
        "OFF",
        "DEF",
        "TRB",
        "AST",
        "TO",
        "STL",
        "BLK",
        "PF",
    ]:
        if col in out.columns:
            vals = pd.to_numeric(out[col], errors="coerce")
            out[f"{col}_PerGame"] = vals / gp
    return out


def build_training_table() -> pd.DataFrame:
    ncaa = clean_frame(pd.read_csv(RAW / "ncaa_stats_all_years.csv", low_memory=False))
    nba = clean_frame(pd.read_csv(RAW / "nba_stats_all_years.csv", low_memory=False))
    ncaa = per_game_from_season(ncaa)
    nba = per_game_from_season(nba)

    ncaa_seasons = ncaa.groupby("Player").size().rename("NCAA_Seasons")
    last_ncaa = (
        ncaa.sort_values(["Player", "Year", "GP"])
        .groupby("Player", as_index=False)
        .tail(1)
        .merge(ncaa_seasons, on="Player", how="left")
    )

    first_nba = nba.sort_values(["Player", "Year", "GP"]).groupby("Player", as_index=False).head(1)

    joined = last_ncaa.merge(first_nba, on="Player", suffixes=("_NCAA", "_NBA"), how="inner")
    joined["DraftGap"] = joined["Year_NBA"] - joined["Year_NCAA"]
    # Drop likely name collisions / non-linear paths.
    joined = joined[(joined["DraftGap"] >= 0) & (joined["DraftGap"] <= 4)].copy()
    joined = joined[joined["GP_NCAA"].fillna(0) >= 10]
    joined = joined[joined["GP_NBA"].fillna(0) >= 5]

    # Recompute per-game if totals exist but per-game is missing.
    for side in ("NCAA", "NBA"):
        gp = joined[f"GP_{side}"].replace(0, np.nan)
        for stat in (
            "Min",
            "PTS",
            "TRB",
            "AST",
            "STL",
            "BLK",
            "TO",
            "FGM",
            "FGA",
            "3PM",
            "3PA",
            "FTM",
            "FTA",
            "OFF",
            "DEF",
            "PF",
        ):
            pg = f"{stat}_PerGame_{side}"
            total = f"{stat}_{side}"
            if total in joined.columns:
                if pg not in joined.columns:
                    joined[pg] = joined[total] / gp
                else:
                    joined[pg] = joined[pg].fillna(joined[total] / gp)

    # FG%/3P%/FT% may already be ratios 0-1 — normalize college + NBA to 0–100.
    for rate in (
        "FG%_NCAA",
        "3P%_NCAA",
        "FT%_NCAA",
        "FG%_NBA",
        "3P%_NBA",
        "FT%_NBA",
    ):
        if rate in joined.columns:
            joined[rate] = joined[rate].apply(
                lambda x: x * 100 if pd.notna(x) and x <= 1.5 else x
            )

    joined = attach_school_alumni(joined, "Team_NCAA")

    meta = [
        "Player",
        "Team_NCAA",
        "Year_NCAA",
        "Team_NBA",
        "Year_NBA",
    ]
    keep = meta + FEATURE_COLS + TARGET_COLS
    missing = [c for c in keep if c not in joined.columns]
    if missing:
        raise KeyError(f"Missing expected columns: {missing}")
    out = joined.loc[:, keep].copy()
    out = out.loc[:, ~out.columns.duplicated()]
    # Impute rare remaining feature holes with train-safe medians after filter.
    for c in FEATURE_COLS:
        if out[c].isna().any():
            out[c] = out[c].fillna(out[c].median())
    out = out.dropna(subset=TARGET_COLS).reset_index(drop=True)
    return out


def walk_forward_eval(df: pd.DataFrame) -> dict:
    years = sorted(df["Year_NBA"].unique())
    # Need enough history; evaluate from mid panel onward.
    test_years = [y for y in years if y >= 2014]
    per_target = {t: {"y_true": [], "y_pred": [], "baseline": []} for t in TARGET_COLS}
    fold_rows = []

    for year in test_years:
        train = df[df["Year_NBA"] < year]
        test = df[df["Year_NBA"] == year]
        if len(train) < 80 or len(test) < 8:
            continue
        model = Pipeline(
            [
                ("scaler", StandardScaler()),
                ("boost", FeatureBoost(FEATURE_COLS, TRANSLATABLE_FEATURE_BOOST)),
                ("model", MultiOutputRegressor(Ridge(alpha=1.0))),
            ]
        )
        model.fit(train[FEATURE_COLS], train[TARGET_COLS])
        pred = model.predict(test[FEATURE_COLS])
        # baseline: scaled NCAA per-game translation heuristic
        baseline = np.column_stack(
            [
                test["Min_PerGame_NCAA"].to_numpy() * 0.72,
                test["PTS_PerGame_NCAA"].to_numpy() * 0.45,
                test["TRB_PerGame_NCAA"].to_numpy() * 0.55,
                test["AST_PerGame_NCAA"].to_numpy() * 0.5,
                test["STL_PerGame_NCAA"].to_numpy() * 0.55,
                test["BLK_PerGame_NCAA"].to_numpy() * 0.55,
                test["TO_PerGame_NCAA"].to_numpy() * 0.55,
                # Shooting % baseline: mild mean-reversion from college rates.
                test["FG%_NCAA"].to_numpy() * 0.92 + 3.5,
                test["3P%_NCAA"].to_numpy() * 0.85 + 4.0,
                test["FT%_NCAA"].to_numpy() * 0.95 + 2.0,
                np.full(len(test), train["GP_NBA"].mean()),
            ]
        )
        for i, t in enumerate(TARGET_COLS):
            per_target[t]["y_true"].extend(test[t].tolist())
            per_target[t]["y_pred"].extend(pred[:, i].tolist())
            per_target[t]["baseline"].extend(baseline[:, i].tolist())
        fold_rows.append(
            {
                "year": int(year),
                "train_n": int(len(train)),
                "test_n": int(len(test)),
                "pts_mae": float(
                    mean_absolute_error(
                        test["PTS_PerGame_NBA"],
                        pred[:, TARGET_COLS.index("PTS_PerGame_NBA")],
                    )
                ),
            }
        )

    metrics = []
    for t in TARGET_COLS:
        yt = np.array(per_target[t]["y_true"])
        yp = np.array(per_target[t]["y_pred"])
        yb = np.array(per_target[t]["baseline"])
        if len(yt) == 0:
            continue
        metrics.append(
            {
                "target": t,
                "label": TARGET_LABELS[t],
                "n": int(len(yt)),
                "mae": round(float(mean_absolute_error(yt, yp)), 3),
                "rmse": round(float(math.sqrt(mean_squared_error(yt, yp))), 3),
                "r2": round(float(r2_score(yt, yp)), 3),
                "baseline_mae": round(float(mean_absolute_error(yt, yb)), 3),
                "lift_vs_baseline": round(
                    float(mean_absolute_error(yt, yb) - mean_absolute_error(yt, yp)), 3
                ),
            }
        )
    return {"folds": fold_rows, "metrics": metrics}


def export_model_json(pipeline: Pipeline, feature_cols: list[str], target_cols: list[str]) -> dict:
    scaler: StandardScaler = pipeline.named_steps["scaler"]
    multi: MultiOutputRegressor = pipeline.named_steps["model"]
    targets = []
    for i, est in enumerate(multi.estimators_):
        targets.append(
            {
                "target": target_cols[i],
                "label": TARGET_LABELS[target_cols[i]],
                "intercept": float(est.intercept_),
                "coefficients": [float(c) for c in est.coef_],
            }
        )
    return {
        "modelVersion": "prospect-lab-ridge-v6",
        "modelFamily": "StandardScaler + FeatureBoost + MultiOutput Ridge",
        "alpha": 1.0,
        "features": feature_cols,
        "featureBoost": {k: float(v) for k, v in TRANSLATABLE_FEATURE_BOOST.items()},
        "scaler": {
            "mean": [float(x) for x in scaler.mean_],
            "scale": [float(x) for x in scaler.scale_],
        },
        "targets": targets,
        "residualStd": {},
    }


def residual_std(df: pd.DataFrame, pipeline: Pipeline) -> dict[str, float]:
    pred = pipeline.predict(df[FEATURE_COLS])
    out = {}
    for i, t in enumerate(TARGET_COLS):
        resid = df[t].to_numpy() - pred[:, i]
        out[t] = float(np.std(resid))
    return out


def build_prospect_catalog(training_players: set[str]) -> pd.DataFrame:
    ncaa = clean_frame(pd.read_csv(RAW / "ncaa_stats_all_years.csv", low_memory=False))
    ncaa = per_game_from_season(ncaa)
    seasons = ncaa.groupby("Player").size().rename("NCAA_Seasons")
    latest = ncaa.sort_values(["Player", "Year", "GP"]).groupby("Player", as_index=False).tail(1)
    latest = latest.merge(seasons, left_on="Player", right_index=True, how="left")
    # Focus on current / recent college seasons for the scout desk.
    # Year is season-ending year (2027 == 2026-27).
    latest = latest[(latest["Year"] >= 2025) & (latest["GP"] >= 5)].copy()
    latest["DraftGap"] = 1  # default assumption for projection
    latest["inTrainingSet"] = latest["Player"].isin(training_players)
    for rate in ("FG%", "3P%", "FT%"):
        latest[rate] = latest[rate].apply(
            lambda x: x * 100 if pd.notna(x) and x <= 1.5 else x
        )
    rename = {
        "Team": "Team_NCAA",
        "Year": "Year_NCAA",
        "GP": "GP_NCAA",
        "Min_PerGame": "Min_PerGame_NCAA",
        "PTS_PerGame": "PTS_PerGame_NCAA",
        "FGM_PerGame": "FGM_PerGame_NCAA",
        "FGA_PerGame": "FGA_PerGame_NCAA",
        "FG%": "FG%_NCAA",
        "3PM_PerGame": "3PM_PerGame_NCAA",
        "3PA_PerGame": "3PA_PerGame_NCAA",
        "3P%": "3P%_NCAA",
        "FTM_PerGame": "FTM_PerGame_NCAA",
        "FTA_PerGame": "FTA_PerGame_NCAA",
        "FT%": "FT%_NCAA",
        "OFF_PerGame": "OFF_PerGame_NCAA",
        "DEF_PerGame": "DEF_PerGame_NCAA",
        "TRB_PerGame": "TRB_PerGame_NCAA",
        "AST_PerGame": "AST_PerGame_NCAA",
        "TO_PerGame": "TO_PerGame_NCAA",
        "STL_PerGame": "STL_PerGame_NCAA",
        "BLK_PerGame": "BLK_PerGame_NCAA",
        "PF_PerGame": "PF_PerGame_NCAA",
    }
    latest = latest.rename(columns=rename)
    latest = attach_school_alumni(latest, "Team_NCAA")
    latest = latest.loc[:, ~latest.columns.duplicated()].copy()
    cols = [
        "Player",
        "Team_NCAA",
        "Year_NCAA",
        "inTrainingSet",
    ] + FEATURE_COLS
    missing = [c for c in cols if c not in latest.columns]
    if missing:
        raise KeyError(f"Catalog missing columns: {missing}")
    return latest[cols].dropna(subset=FEATURE_COLS).reset_index(drop=True)


def main() -> None:
    PROCESSED.mkdir(parents=True, exist_ok=True)
    MODELS.mkdir(parents=True, exist_ok=True)

    train_df = build_training_table()
    train_df.to_csv(PROCESSED / "ncaa_to_nba_training.csv", index=False)

    eval_summary = walk_forward_eval(train_df)

    final = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("boost", FeatureBoost(FEATURE_COLS, TRANSLATABLE_FEATURE_BOOST)),
            ("model", MultiOutputRegressor(Ridge(alpha=1.0))),
        ]
    )
    final.fit(train_df[FEATURE_COLS], train_df[TARGET_COLS])
    joblib.dump(final, MODELS / "prospect_ridge.joblib")

    model_json = export_model_json(final, FEATURE_COLS, TARGET_COLS)
    model_json["residualStd"] = residual_std(train_df, final)
    model_json["training"] = {
        "n": int(len(train_df)),
        "yearNbaMin": int(train_df["Year_NBA"].min()),
        "yearNbaMax": int(train_df["Year_NBA"].max()),
        "yearNcaaMin": int(train_df["Year_NCAA"].min()),
        "yearNcaaMax": int(train_df["Year_NCAA"].max()),
    }
    model_json["evaluation"] = eval_summary

    # Feature importance = mean |coef| across targets on scaled features
    importances = []
    for fi, feature in enumerate(FEATURE_COLS):
        vals = [abs(t["coefficients"][fi]) for t in model_json["targets"]]
        importances.append(
            {
                "feature": feature,
                "importance": round(float(np.mean(vals)), 4),
            }
        )
    importances.sort(key=lambda x: x["importance"], reverse=True)
    model_json["featureImportance"] = importances

    catalog = build_prospect_catalog(set(train_df["Player"]))
    # Score catalog with the final model for fast UI defaults
    scored = catalog.copy()
    preds = final.predict(scored[FEATURE_COLS])
    for i, t in enumerate(TARGET_COLS):
        scored[t.replace("_NBA", "_Pred")] = np.round(preds[:, i], 2)
        std = model_json["residualStd"][t]
        scored[t.replace("_NBA", "_Low")] = np.round(preds[:, i] - 1.28 * std, 2)
        scored[t.replace("_NBA", "_High")] = np.round(preds[:, i] + 1.28 * std, 2)

    scored.to_csv(PROCESSED / "prospect_catalog.csv", index=False)

    def records_from(df: pd.DataFrame) -> list[dict]:
        clean = df.where(pd.notnull(df), None)
        out = clean.to_dict(orient="records")
        for row in out:
            for k, v in list(row.items()):
                if v is None:
                    row[k] = "" if k in {"Player", "Team_NCAA"} else None
                elif isinstance(v, float):
                    if math.isnan(v) or math.isinf(v):
                        row[k] = None
                    else:
                        row[k] = round(v, 3)
                elif hasattr(v, "item"):
                    row[k] = v.item()
        return out

    # Current season first for autocomplete, then other recent seasons.
    current = scored[scored["Year_NCAA"] == scored["Year_NCAA"].max()].copy()
    recent = scored.sort_values(
        ["Year_NCAA", "PTS_PerGame_Pred"], ascending=[False, False]
    )
    # Cap shipped JSON size while covering the active season deeply.
    catalog_records = records_from(
        pd.concat(
            [
                current.sort_values("PTS_PerGame_Pred", ascending=False).head(2500),
                recent.head(500),
            ]
        ).drop_duplicates(subset=["Player", "Year_NCAA"])
    )

    payload = {
        **model_json,
        "prospects": catalog_records,
    }
    (MODELS / "prospect_model.json").write_text(json.dumps(payload))
    app_data = ROOT / "src" / "data"
    app_data.mkdir(parents=True, exist_ok=True)
    (app_data / "prospect_model.json").write_text(json.dumps(payload))
    (PROCESSED / "evaluation.json").write_text(json.dumps(eval_summary, indent=2))

    print(f"training rows: {len(train_df)}")
    print(f"catalog rows: {len(scored)}")
    print("metrics:")
    for m in eval_summary["metrics"]:
        print(
            f"  {m['label']}: MAE={m['mae']} baseline={m['baseline_mae']} lift={m['lift_vs_baseline']} R2={m['r2']}"
        )


if __name__ == "__main__":
    main()
