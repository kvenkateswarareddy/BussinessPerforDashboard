from __future__ import annotations

import csv
import io
import math
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.api import OLS, add_constant
from statsmodels.stats.diagnostic import het_breuschpagan
from statsmodels.stats.outliers_influence import variance_inflation_factor
from statsmodels.stats.stattools import durbin_watson

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_ROWS = 100_000
MAX_COLUMNS = 200
DEFAULT_PREDICTORS = [
    "big_data_volume",
    "big_data_variety",
    "big_data_velocity",
    "open_innovation",
    "digital_technology_adoption",
    "sales_growth",
    "profit_margin",
]


def parse_csv(content: bytes) -> pd.DataFrame:
    if not content:
        raise ValueError("The uploaded CSV file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise ValueError("CSV uploads are limited to 10 MB.")
    try:
        text_content = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV must use UTF-8 encoding.") from exc

    try:
        reader = csv.reader(io.StringIO(text_content), strict=True)
        header = next(reader, None)
        if not header or not any(value.strip() for value in header):
            raise ValueError("CSV must include a header row and at least one column.")
        columns = [value.strip() for value in header]
        if any(not column for column in columns):
            raise ValueError("CSV column names cannot be blank.")
        if len(columns) > MAX_COLUMNS:
            raise ValueError(f"CSV cannot contain more than {MAX_COLUMNS} columns.")
        if len(set(columns)) != len(columns):
            raise ValueError("CSV column names must be unique after trimming spaces.")
        for row_number, row in enumerate(reader, start=2):
            if row and len(row) != len(columns):
                raise ValueError(
                    f"CSV row {row_number} has {len(row)} fields; expected {len(columns)}."
                )
    except csv.Error as exc:
        raise ValueError(f"Could not parse CSV: {exc}") from exc

    try:
        frame = pd.read_csv(io.BytesIO(content), encoding="utf-8-sig", low_memory=False)
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError, ValueError) as exc:
        raise ValueError(f"Could not parse CSV: {exc}") from exc
    frame.columns = columns
    if frame.empty:
        raise ValueError("CSV must contain at least one data row.")
    if len(frame) > MAX_ROWS:
        raise ValueError(f"CSV cannot contain more than {MAX_ROWS} data rows.")
    if frame.shape[1] != len(columns):
        raise ValueError("CSV rows must have the same number of fields as the header.")
    for column in frame.columns:
        numeric = pd.to_numeric(frame[column], errors="coerce")
        if np.isinf(numeric.to_numpy(dtype=float, na_value=np.nan)).any():
            raise ValueError(
                f"Column '{column}' contains infinite numeric values. Replace them with finite values or blanks."
            )
    return frame


def describe_quality(frame: pd.DataFrame) -> dict[str, Any]:
    invalid_numeric: dict[str, int] = {}
    for column in frame.columns:
        if pd.api.types.is_numeric_dtype(frame[column]):
            numeric = pd.to_numeric(frame[column], errors="coerce")
            invalid_numeric[column] = int((numeric.notna() & ~np.isfinite(numeric)).sum())
        else:
            non_empty = frame[column].notna() & frame[column].astype(str).str.strip().ne("")
            converted = pd.to_numeric(frame.loc[non_empty, column], errors="coerce")
            invalid_count = int((converted.isna() | ~np.isfinite(converted)).sum())
            if converted.notna().any() and invalid_count:
                invalid_numeric[column] = invalid_count
    return {
        "rows": int(len(frame)),
        "columns": int(len(frame.columns)),
        "missing_cells": int(frame.isna().sum().sum()),
        "missing_by_column": frame.isna().sum().astype(int).to_dict(),
        "duplicate_rows": int(frame.duplicated().sum()),
        "invalid_numeric": invalid_numeric,
        "data_types": {column: str(dtype) for column, dtype in frame.dtypes.items()},
    }


def numeric_columns(frame: pd.DataFrame) -> list[str]:
    columns = []
    for column in frame.columns:
        series = pd.to_numeric(frame[column], errors="coerce").replace([np.inf, -np.inf], np.nan)
        if series.notna().sum() >= 2 and series.nunique(dropna=True) >= 2:
            columns.append(column)
    return columns


def _analysis_frame(frame: pd.DataFrame, columns: list[str]) -> pd.DataFrame:
    if not columns or len(set(columns)) != len(columns):
        raise ValueError("Select distinct numeric columns for this analysis.")
    missing = [column for column in columns if column not in frame.columns]
    if missing:
        raise ValueError(f"Selected column(s) are not in the dataset: {', '.join(missing)}.")
    data = pd.DataFrame(
        {column: pd.to_numeric(frame[column], errors="coerce") for column in columns}
    ).replace([np.inf, -np.inf], np.nan)
    complete = data.dropna()
    if len(complete) < 3:
        raise ValueError("At least three complete records are required for this analysis.")
    if any(complete[column].nunique() < 2 for column in columns):
        raise ValueError("Every selected analysis variable must have at least two distinct values.")
    return complete


def correlation_analysis(
    frame: pd.DataFrame, outcome: str, predictors: list[str]
) -> pd.DataFrame:
    results: list[dict[str, Any]] = []
    for predictor in predictors:
        if predictor == outcome:
            continue
        data = pd.DataFrame(
            {
                outcome: pd.to_numeric(frame[outcome], errors="coerce"),
                predictor: pd.to_numeric(frame[predictor], errors="coerce"),
            }
        ).replace([np.inf, -np.inf], np.nan).dropna()
        if len(data) < 3 or data[outcome].nunique() < 2 or data[predictor].nunique() < 2:
            continue
        pearson = stats.pearsonr(data[outcome], data[predictor])
        spearman = stats.spearmanr(data[outcome], data[predictor])
        results.append(
            {
                "Variable": predictor,
                "N": int(len(data)),
                "Pearson r": float(pearson.statistic),
                "Pearson p": float(pearson.pvalue),
                "Spearman rho": float(spearman.statistic),
                "Spearman p": float(spearman.pvalue),
            }
        )
    return pd.DataFrame(results)


def regression_analysis(
    frame: pd.DataFrame, outcome: str, predictors: list[str]
) -> dict[str, Any]:
    if not predictors:
        raise ValueError("Select at least one numeric predictor.")
    if outcome in predictors:
        raise ValueError("The outcome cannot also be a predictor.")
    complete = _analysis_frame(frame, [outcome, *predictors])
    if len(complete) <= len(predictors) + 1:
        raise ValueError("Not enough complete records remain for the selected regression model.")
    design = add_constant(complete[predictors], has_constant="add")
    model = OLS(complete[outcome], design).fit()
    confidence_intervals = model.conf_int(alpha=0.05)
    coefficients = []
    for name, value in model.params.items():
        if name == "const":
            continue
        coefficients.append(
            {
                "Variable": name,
                "Coefficient": float(value),
                "Std. error": float(model.bse[name]),
                "95% CI low": float(confidence_intervals.loc[name, 0]),
                "95% CI high": float(confidence_intervals.loc[name, 1]),
                "p-value": float(model.pvalues[name]),
            }
        )

    warnings = []
    vif: list[dict[str, Any]] = []
    if len(predictors) > 1:
        for index, column in enumerate(predictors, start=1):
            value = float(variance_inflation_factor(design.to_numpy(), index))
            vif.append({"Variable": column, "VIF": value if math.isfinite(value) else None})
            if not math.isfinite(value) or value >= 5:
                warnings.append(f"Potential multicollinearity for {column} (VIF ≥ 5).")
    residuals = model.resid
    diagnostics: dict[str, float] = {
        "Durbin-Watson": float(durbin_watson(residuals)),
    }
    if len(complete) > len(predictors) + 2:
        try:
            _, bp_pvalue, _, _ = het_breuschpagan(residuals, design)
            diagnostics["Breusch-Pagan p-value"] = float(bp_pvalue)
            if bp_pvalue < 0.05:
                warnings.append("Breusch–Pagan test suggests non-constant residual variance.")
        except (ValueError, np.linalg.LinAlgError):
            warnings.append("Residual variance diagnostic could not be calculated.")
    if len(residuals) >= 3:
        _, shapiro_pvalue = stats.shapiro(
            residuals.sample(min(len(residuals), 5_000), random_state=42)
        )
        diagnostics["Shapiro-Wilk p-value"] = float(shapiro_pvalue)
        if shapiro_pvalue < 0.05:
            warnings.append("Shapiro–Wilk test suggests residuals may not be normally distributed.")
    if len(complete) < 30:
        warnings.append("Fewer than 30 complete records are available; estimates may be unstable.")
    excluded = len(frame) - len(complete)
    if excluded:
        warnings.append(f"{excluded} rows with missing or nonnumeric selected values were excluded.")
    return {
        "n": int(len(complete)),
        "excluded": int(excluded),
        "r_squared": float(model.rsquared),
        "adjusted_r_squared": float(model.rsquared_adj),
        "f_statistic": float(model.fvalue) if model.fvalue is not None else None,
        "f_p_value": float(model.f_pvalue) if model.f_pvalue is not None else None,
        "coefficients": pd.DataFrame(coefficients),
        "vif": pd.DataFrame(vif),
        "diagnostics": diagnostics,
        "warnings": warnings,
    }


def mediation_analysis(
    frame: pd.DataFrame,
    predictor: str,
    mediator: str,
    outcome: str,
    bootstraps: int = 1_000,
    seed: int = 42,
) -> dict[str, Any]:
    if len({predictor, mediator, outcome}) != 3:
        raise ValueError("Predictor, mediator, and outcome must be distinct columns.")
    if not 100 <= bootstraps <= 10_000:
        raise ValueError("Bootstrap iterations must be between 100 and 10,000.")
    data = _analysis_frame(frame, [predictor, mediator, outcome])
    if len(data) < 10:
        raise ValueError("Mediation analysis requires at least 10 complete records.")
    x = data[predictor].to_numpy(dtype=float)
    m = data[mediator].to_numpy(dtype=float)
    y = data[outcome].to_numpy(dtype=float)
    path_a = OLS(m, add_constant(x)).fit()
    path_b_design = add_constant(pd.DataFrame({"predictor": x, "mediator": m}))
    path_b = OLS(y, path_b_design).fit()
    total_model = OLS(y, add_constant(x)).fit()
    indirect = float(path_a.params[1] * path_b.params["mediator"])

    rng = np.random.default_rng(seed)
    boot_effects = np.empty(bootstraps, dtype=float)
    for index in range(bootstraps):
        sample = rng.integers(0, len(data), len(data))
        sample_x, sample_m, sample_y = x[sample], m[sample], y[sample]
        model_a = OLS(sample_m, add_constant(sample_x)).fit()
        model_b_design = add_constant(
            pd.DataFrame({"predictor": sample_x, "mediator": sample_m})
        )
        model_b = OLS(sample_y, model_b_design).fit()
        boot_effects[index] = model_a.params[1] * model_b.params["mediator"]
    low, high = np.percentile(boot_effects, [2.5, 97.5])
    return {
        "n": int(len(data)),
        "excluded": int(len(frame) - len(data)),
        "path_a": float(path_a.params[1]),
        "path_b": float(path_b.params["mediator"]),
        "direct": float(path_b.params["predictor"]),
        "indirect": indirect,
        "total": float(total_model.params[1]),
        "indirect_ci_low": float(low),
        "indirect_ci_high": float(high),
        "bootstraps": int(bootstraps),
    }


def moderation_analysis(
    frame: pd.DataFrame, predictor: str, moderator: str, outcome: str
) -> dict[str, Any]:
    if len({predictor, moderator, outcome}) != 3:
        raise ValueError("Predictor, moderator, and outcome must be distinct columns.")
    data = _analysis_frame(frame, [predictor, moderator, outcome])
    if len(data) < 5:
        raise ValueError("Moderation analysis requires at least five complete records.")
    x = data[predictor] - data[predictor].mean()
    z = data[moderator] - data[moderator].mean()
    design = add_constant(pd.DataFrame({"Predictor": x, "Moderator": z, "Interaction": x * z}))
    model = OLS(data[outcome], design).fit()
    intervals = model.conf_int(alpha=0.05)
    coefficients = pd.DataFrame(
        [
            {
                "Variable": name,
                "Coefficient": float(model.params[name]),
                "Std. error": float(model.bse[name]),
                "95% CI low": float(intervals.loc[name, 0]),
                "95% CI high": float(intervals.loc[name, 1]),
                "p-value": float(model.pvalues[name]),
            }
            for name in ["Predictor", "Moderator", "Interaction"]
        ]
    )
    excluded = len(frame) - len(data)
    return {
        "n": int(len(data)),
        "excluded": int(excluded),
        "r_squared": float(model.rsquared),
        "coefficients": coefficients,
        "interaction_p_value": float(model.pvalues["Interaction"]),
    }


def prediction_analysis(frame: pd.DataFrame, target: str, features: list[str]) -> dict[str, Any]:
    from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
    from sklearn.linear_model import LinearRegression
    from sklearn.metrics import mean_absolute_error, r2_score
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    if not features or target in features:
        raise ValueError("Select a target and at least one different predictor.")
    data = _analysis_frame(frame, [target, *features])
    if len(data) < 8:
        raise ValueError("Prediction requires at least eight complete records.")
    X_train, X_test, y_train, y_test = train_test_split(
        data[features], data[target], test_size=0.25, random_state=42
    )
    models = {
        "Linear Regression": make_pipeline(StandardScaler(), LinearRegression()),
        "Random Forest": RandomForestRegressor(n_estimators=200, random_state=42),
        "Gradient Boosting": GradientBoostingRegressor(random_state=42),
    }
    results = []
    for name, model in models.items():
        model.fit(X_train, y_train)
        prediction = model.predict(X_test)
        results.append(
            {
                "Model": name,
                "MAE": float(mean_absolute_error(y_test, prediction)),
                "R²": float(r2_score(y_test, prediction)),
            }
        )
    return {
        "results": pd.DataFrame(results),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "excluded": int(len(frame) - len(data)),
    }
