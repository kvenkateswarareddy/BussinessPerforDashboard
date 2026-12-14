from __future__ import annotations

import hashlib
import io
import re
import sqlite3
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import numpy as np
import pandas as pd
import plotly.express as px
import streamlit as st

from app.analytics import (
    DEFAULT_PREDICTORS,
    correlation_analysis,
    describe_quality,
    mediation_analysis,
    moderation_analysis,
    numeric_columns,
    parse_csv,
    prediction_analysis,
    regression_analysis,
)

DEMO_PATH = BACKEND_DIR / "app" / "data" / "demo_data.csv"
SAMPLE_DATASETS = {
    "Retail": BACKEND_DIR / "app" / "data" / "retail_performance.csv",
    "Financial services": BACKEND_DIR / "app" / "data" / "financial_services_performance.csv",
    "Healthcare": BACKEND_DIR / "app" / "data" / "healthcare_performance.csv",
    "Manufacturing": BACKEND_DIR / "app" / "data" / "manufacturing_performance.csv",
    "Technology": BACKEND_DIR / "app" / "data" / "technology_performance.csv",
}
DATABASE_PATH = BACKEND_DIR / "business_dashboard.db"
ANALYSIS_RESULT_KEYS = (
    "regression_result",
    "mediation_result",
    "moderation_result",
    "prediction_result",
)

st.set_page_config(
    page_title="Business Performance Analytics",
    page_icon="📊",
    layout="wide",
    initial_sidebar_state="auto",
)


def initialize_database() -> None:
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS active_dataset (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                data_json TEXT NOT NULL,
                source TEXT NOT NULL,
                filename TEXT NOT NULL
            )
            """
        )
        stored = connection.execute(
            "SELECT 1 FROM active_dataset WHERE id = 1"
        ).fetchone()
    if stored is None:
        if not DEMO_PATH.is_file():
            raise FileNotFoundError(f"Synthetic demo dataset is missing: {DEMO_PATH}")
        demo = pd.read_csv(DEMO_PATH)
        save_dataset(demo, "synthetic-demo", DEMO_PATH.name)


def save_dataset(frame: pd.DataFrame, source: str, filename: str) -> None:
    payload = frame.to_json(orient="table", date_format="iso")
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS active_dataset (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                data_json TEXT NOT NULL,
                source TEXT NOT NULL,
                filename TEXT NOT NULL
            )
            """
        )
        connection.execute(
            """
            INSERT INTO active_dataset (id, data_json, source, filename)
            VALUES (1, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                data_json = excluded.data_json,
                source = excluded.source,
                filename = excluded.filename
            """,
            (payload, source, filename),
        )


def load_dataset() -> tuple[pd.DataFrame, str, str]:
    initialize_database()
    with sqlite3.connect(DATABASE_PATH) as connection:
        row = connection.execute(
            "SELECT data_json, source, filename FROM active_dataset WHERE id = 1"
        ).fetchone()
    if row is None:
        raise RuntimeError("Active dataset could not be initialized.")
    return pd.read_json(io.StringIO(row[0]), orient="table"), row[1], row[2]


def display_source(source: str) -> str:
    if source in {"synthetic-demo", "synthetic-sample"}:
        return "Synthetic sample data"
    return "User-uploaded data"


def is_synthetic_source(source: str) -> bool:
    return source in {"synthetic-demo", "synthetic-sample"}


def clear_analysis_results() -> None:
    for key in ANALYSIS_RESULT_KEYS:
        st.session_state.pop(key, None)


def make_report(frame: pd.DataFrame, source: str, filename: str) -> str:
    quality = describe_quality(frame)
    lines = [
        "# Business Performance Analytics Report",
        "",
        f"- Dataset: {filename}",
        f"- Source: {display_source(source)}",
        f"- Records: {quality['rows']}",
        f"- Columns: {quality['columns']}",
        f"- Missing cells: {quality['missing_cells']}",
        f"- Duplicate rows: {quality['duplicate_rows']}",
        "",
        "## Big Data indicators",
    ]
    for column in ["big_data_volume", "big_data_variety", "big_data_velocity"]:
        if column not in frame.columns:
            lines.append(f"- {column}: Not available in this dataset")
            continue
        values = pd.to_numeric(frame[column], errors="coerce")
        lines.append(
            f"- {column}: mean={values.mean():.4g}; median={values.median():.4g}; "
            f"standard deviation={values.std():.4g}"
        )
    lines.extend(
        [
            "",
            "## Caveats",
            "- Analyses use the active dataset and report complete-case counts where relevant.",
            "- Statistical association does not establish causation.",
            "- Synthetic demo data is for software demonstration only and is not empirical evidence.",
            "- Mediation and moderation findings require valid measures, defensible theory, and appropriate study design.",
        ]
    )
    return "\n".join(lines) + "\n"


def render_overview(frame: pd.DataFrame, source: str, filename: str) -> None:
    st.title("Business performance overview")
    st.caption(f"Active dataset: **{filename}** · Source: **{display_source(source)}**")
    if is_synthetic_source(source):
        st.info("Synthetic sample data is shown for demonstration; it is not real company data.")

    quality = describe_quality(frame)
    metrics = [
        ("Records", f"{quality['rows']:,}"),
        (
            "Business performance",
            f"{pd.to_numeric(frame['business_performance'], errors='coerce').mean():.1f}"
            if "business_performance" in frame.columns
            else "Not available",
        ),
        (
            "Big Data volume",
            f"{pd.to_numeric(frame['big_data_volume'], errors='coerce').mean():.1f}"
            if "big_data_volume" in frame.columns
            else "Not available",
        ),
        (
            "Missing data",
            f"{quality['missing_cells'] / max(frame.size, 1) * 100:.1f}%",
        ),
    ]
    columns = st.columns(4)
    for column, (label, value) in zip(columns, metrics):
        column.metric(label, value)

    left, right = st.columns(2)
    indicators = [
        column
        for column in [
            "big_data_volume",
            "big_data_variety",
            "big_data_velocity",
            "open_innovation",
            "digital_technology_adoption",
        ]
        if column in frame.columns
    ]
    with left:
        st.subheader("Available indicator averages")
        if indicators:
            summary = pd.DataFrame(
                {
                    "Indicator": [column.replace("_", " ").title() for column in indicators],
                    "Mean": [
                        pd.to_numeric(frame[column], errors="coerce").mean()
                        for column in indicators
                    ],
                }
            )
            st.plotly_chart(
                px.bar(summary, x="Indicator", y="Mean", color="Indicator"),
                use_container_width=True,
            )
        else:
            st.info("No Big Data or innovation indicators are available.")
    with right:
        st.subheader("Business performance in current records")
        if "business_performance" in frame.columns:
            plot_frame = frame[["business_performance"]].copy()
            plot_frame["Record"] = (
                frame["company_id"].astype(str).to_numpy()
                if "company_id" in frame.columns
                else [str(index + 1) for index in range(len(frame))]
            )
            st.plotly_chart(
                px.line(
                    plot_frame,
                    x="Record",
                    y="business_performance",
                    markers=True,
                    labels={"business_performance": "Business performance"},
                ),
                use_container_width=True,
            )
        else:
            st.info("Business performance is not available in this dataset.")

    st.subheader("Dataset preview")
    st.dataframe(frame.head(10), use_container_width=True, hide_index=True)
    st.caption("All analyses are exploratory; statistical association does not establish causation.")


def render_dataset(frame: pd.DataFrame, source: str, filename: str) -> None:
    st.title("Dataset management")
    st.caption(f"Current dataset: {filename} ({display_source(source)})")
    st.write("Load a sample dataset or upload a CSV to replace the active dataset. The active dataset is stored locally in SQLite.")
    sample_name = st.selectbox("Built-in sample datasets", list(SAMPLE_DATASETS))
    if st.button("Load selected sample dataset"):
        sample_path = SAMPLE_DATASETS[sample_name]
        if not sample_path.is_file():
            st.error(f"Sample dataset is missing: {sample_path}")
        else:
            sample_frame = pd.read_csv(sample_path)
            save_dataset(sample_frame, "synthetic-sample", sample_path.name)
            clear_analysis_results()
            st.rerun()

    st.subheader("Upload your own dataset")
    uploaded = st.file_uploader(
        "Upload company-level CSV",
        type=["csv"],
        help="UTF-8 CSV, maximum 10 MB, 100,000 rows, and 200 columns.",
    )
    if uploaded is not None:
        uploaded_content = uploaded.getvalue()
        upload_signature = (uploaded.name, hashlib.sha256(uploaded_content).hexdigest())
        if upload_signature != st.session_state.get("upload_signature"):
            try:
                new_frame = parse_csv(uploaded_content)
            except ValueError as exc:
                st.error(str(exc))
            else:
                safe_filename = re.split(r"[/\\]", uploaded.name)[-1]
                save_dataset(new_frame, "user-uploaded", safe_filename)
                st.session_state["upload_signature"] = upload_signature
                clear_analysis_results()
                st.success(f"Loaded {len(new_frame):,} rows and {len(new_frame.columns)} columns.")
                st.rerun()
    if source != "synthetic-demo" and st.button("Restore original demo dataset"):
        if not DEMO_PATH.is_file():
            st.error(f"Synthetic demo dataset is missing: {DEMO_PATH}")
        else:
            save_dataset(pd.read_csv(DEMO_PATH), "synthetic-demo", DEMO_PATH.name)
            clear_analysis_results()
            st.rerun()

    st.subheader("Preview")
    st.dataframe(frame.head(100), use_container_width=True, hide_index=True)
    st.subheader("Column types")
    type_table = pd.DataFrame(
        {"Column": frame.columns, "Data type": [str(dtype) for dtype in frame.dtypes]}
    )
    st.dataframe(type_table, use_container_width=True, hide_index=True)
    st.download_button(
        "Download active dataset as CSV",
        frame.to_csv(index=False).encode("utf-8"),
        file_name=f"cleaned-{filename}",
        mime="text/csv",
    )
    st.caption("Download preserves the current rows and values; it does not impute or remove records.")


def render_quality(frame: pd.DataFrame) -> None:
    st.title("Data quality")
    quality = describe_quality(frame)
    columns = st.columns(4)
    columns[0].metric("Rows", f"{quality['rows']:,}")
    columns[1].metric("Columns", quality["columns"])
    columns[2].metric("Duplicate rows", quality["duplicate_rows"])
    columns[3].metric("Missing cells", quality["missing_cells"])
    missing = pd.DataFrame(
        {
            "Column": list(quality["missing_by_column"]),
            "Missing values": list(quality["missing_by_column"].values()),
            "Data type": [str(frame[column].dtype) for column in quality["missing_by_column"]],
        }
    )
    st.subheader("Missing values by column")
    st.dataframe(
        missing[missing["Missing values"] > 0],
        use_container_width=True,
        hide_index=True,
    )
    st.subheader("Detected nonnumeric values in candidate numeric columns")
    st.dataframe(
        pd.DataFrame(
            [
                {"Column": column, "Invalid numeric values": count}
                for column, count in quality["invalid_numeric"].items()
            ]
        ),
        use_container_width=True,
        hide_index=True,
    )
    st.warning("Missing and invalid values are reported; the app does not silently impute or delete them.")


def render_big_data(frame: pd.DataFrame) -> None:
    st.title("Big Data analytics")
    st.caption("Volume, variety, and velocity are analyzed only if their corresponding columns exist.")
    present = []
    for column in ["big_data_volume", "big_data_variety", "big_data_velocity"]:
        if column not in frame.columns:
            st.info(f"{column.replace('_', ' ').title()}: Not available in this dataset")
            continue
        values = pd.to_numeric(frame[column], errors="coerce").replace([np.inf, -np.inf], np.nan)
        present.append(
            {
                "Indicator": column.replace("_", " ").title(),
                "Mean": values.mean(),
                "Median": values.median(),
                "Std. deviation": values.std(),
                "Minimum": values.min(),
                "Maximum": values.max(),
                "Missing": int(values.isna().sum()),
            }
        )
    if present:
        st.dataframe(pd.DataFrame(present), use_container_width=True, hide_index=True)
        selected = st.selectbox("View distribution", [item["Indicator"] for item in present])
        column = selected.lower().replace(" ", "_")
        distribution = pd.to_numeric(frame[column], errors="coerce").dropna()
        plot_column, box_column = st.columns(2)
        with plot_column:
            st.plotly_chart(
                px.histogram(x=distribution, nbins=20, labels={"x": selected}),
                use_container_width=True,
            )
        with box_column:
            st.plotly_chart(
                px.box(y=distribution, labels={"y": selected}),
                use_container_width=True,
            )


def render_correlations(frame: pd.DataFrame) -> None:
    st.title("Business performance and correlations")
    candidates = numeric_columns(frame)
    if len(candidates) < 2:
        st.info("At least two numeric columns with varying values are required.")
        return
    default_outcome = "business_performance" if "business_performance" in candidates else candidates[0]
    outcome = st.selectbox("Outcome", candidates, index=candidates.index(default_outcome))
    available_predictors = [column for column in candidates if column != outcome]
    predictors = st.multiselect(
        "Predictors",
        available_predictors,
        default=[column for column in DEFAULT_PREDICTORS if column in available_predictors],
    )
    if predictors:
        result = correlation_analysis(frame, outcome, predictors)
        if result.empty:
            st.info("No selected variable pair had enough complete, varying numeric values.")
        else:
            st.dataframe(result, use_container_width=True, hide_index=True)
            st.caption("Pearson estimates linear association. Spearman estimates monotonic rank association.")
    else:
        st.info("Select one or more predictors to calculate correlations.")


def render_regression(frame: pd.DataFrame) -> None:
    st.title("Regression analysis")
    candidates = numeric_columns(frame)
    if len(candidates) < 2:
        st.info("At least two numeric columns with varying values are required.")
        return
    default_outcome = "business_performance" if "business_performance" in candidates else candidates[0]
    outcome = st.selectbox("Continuous outcome", candidates, index=candidates.index(default_outcome))
    predictors = [column for column in candidates if column != outcome]
    defaults = [column for column in DEFAULT_PREDICTORS if column in predictors]
    selected = st.multiselect("Predictor variables", predictors, default=defaults[:5])
    if st.button("Run OLS regression", type="primary", disabled=not selected):
        try:
            st.session_state["regression_result"] = regression_analysis(frame, outcome, selected)
        except ValueError as exc:
            st.error(str(exc))
    result = st.session_state.get("regression_result")
    if result is None:
        st.info("Select an outcome and predictors, then run the model.")
        return
    metrics = st.columns(4)
    metrics[0].metric("Complete observations", result["n"])
    metrics[1].metric("R-squared", f"{result['r_squared']:.3f}")
    metrics[2].metric("Adjusted R²", f"{result['adjusted_r_squared']:.3f}")
    metrics[3].metric("Excluded rows", result["excluded"])
    st.subheader("Coefficient estimates")
    st.dataframe(result["coefficients"], use_container_width=True, hide_index=True)
    st.subheader("Diagnostics")
    st.dataframe(
        pd.DataFrame(
            [{"Diagnostic": key, "Value": value} for key, value in result["diagnostics"].items()]
        ),
        use_container_width=True,
        hide_index=True,
    )
    if not result["vif"].empty:
        st.subheader("Variance inflation factors")
        st.dataframe(result["vif"], use_container_width=True, hide_index=True)
    for warning in result["warnings"]:
        st.warning(warning)
    st.caption("Regression estimates describe association and do not establish causation.")


def render_mediation(frame: pd.DataFrame, source: str) -> None:
    st.title("Mediation analysis")
    candidates = numeric_columns(frame)
    if len(candidates) < 3:
        st.info("Mediation requires three suitable numeric columns: predictor, mediator, and outcome.")
        return
    defaults = ["big_data_volume", "open_innovation", "business_performance"]
    selected_defaults = [
        candidates[min(index, len(candidates) - 1)]
        if default not in candidates
        else default
        for index, default in enumerate(defaults)
    ]
    predictor = st.selectbox("Predictor (X)", candidates, index=candidates.index(selected_defaults[0]), key="med_x")
    mediator_options = [column for column in candidates if column != predictor]
    mediator_default = selected_defaults[1] if selected_defaults[1] in mediator_options else mediator_options[0]
    mediator = st.selectbox("Mediator (M)", mediator_options, index=mediator_options.index(mediator_default), key="med_m")
    outcome_options = [column for column in candidates if column not in {predictor, mediator}]
    outcome_default = selected_defaults[2] if selected_defaults[2] in outcome_options else outcome_options[0]
    outcome = st.selectbox("Outcome (Y)", outcome_options, index=outcome_options.index(outcome_default), key="med_y")
    iterations = st.select_slider("Bootstrap iterations", options=[500, 1_000, 2_000, 5_000], value=1_000)
    if st.button("Run mediation", type="primary"):
        try:
            with st.spinner("Estimating indirect effect and bootstrap interval…"):
                result = mediation_analysis(frame, predictor, mediator, outcome, iterations)
            st.session_state["mediation_result"] = result
        except ValueError as exc:
            st.error(str(exc))
    result = st.session_state.get("mediation_result")
    if result:
        cards = st.columns(5)
        for card, label, key in zip(
            cards,
            ["Path a", "Path b", "Direct effect", "Indirect effect", "Total effect"],
            ["path_a", "path_b", "direct", "indirect", "total"],
        ):
            card.metric(label, f"{result[key]:.3f}")
        st.info(
            f"Bootstrap 95% CI for indirect effect: "
            f"[{result['indirect_ci_low']:.3f}, {result['indirect_ci_high']:.3f}] "
            f"({result['bootstraps']:,} resamples, n={result['n']})."
        )
        if result["excluded"]:
            st.warning(f"{result['excluded']} rows with missing or nonnumeric selected values were excluded.")
        if is_synthetic_source(source):
            st.warning("These are synthetic demonstration estimates, not empirical findings.")
        st.caption("Bootstrap intervals describe sampling uncertainty; they do not establish causal mediation.")


def render_moderation(frame: pd.DataFrame) -> None:
    st.title("Technology moderation")
    candidates = numeric_columns(frame)
    if len(candidates) < 3:
        st.info("Moderation requires numeric predictor, moderator, and outcome columns.")
        return
    predictor_default = "big_data_volume" if "big_data_volume" in candidates else candidates[0]
    predictor = st.selectbox("Predictor (X)", candidates, index=candidates.index(predictor_default), key="mod_x")
    moderator_options = [column for column in candidates if column != predictor]
    moderator_default = (
        "digital_technology_adoption"
        if "digital_technology_adoption" in moderator_options
        else moderator_options[0]
    )
    moderator = st.selectbox(
        "Moderator (Z)", moderator_options, index=moderator_options.index(moderator_default), key="mod_z"
    )
    outcome_options = [column for column in candidates if column not in {predictor, moderator}]
    outcome_default = (
        "business_performance" if "business_performance" in outcome_options else outcome_options[0]
    )
    outcome = st.selectbox(
        "Outcome (Y)", outcome_options, index=outcome_options.index(outcome_default), key="mod_y"
    )
    if st.button("Run moderation", type="primary"):
        try:
            st.session_state["moderation_result"] = moderation_analysis(
                frame, predictor, moderator, outcome
            )
        except ValueError as exc:
            st.error(str(exc))
    result = st.session_state.get("moderation_result")
    if result:
        st.metric("R-squared", f"{result['r_squared']:.3f}")
        st.dataframe(result["coefficients"], use_container_width=True, hide_index=True)
        interaction_p = result["interaction_p_value"]
        if interaction_p < 0.05:
            st.success("The interaction is statistically supported at the 0.05 level.")
        else:
            st.info("The interaction is not statistically supported at the 0.05 level.")
        if result["excluded"]:
            st.warning(f"{result['excluded']} rows with missing or nonnumeric selected values were excluded.")
        st.caption("Variables are mean-centered; an interaction describes association, not causation.")


def render_prediction(frame: pd.DataFrame) -> None:
    st.title("Optional machine-learning prediction")
    candidates = numeric_columns(frame)
    if len(candidates) < 2:
        st.info("At least two numeric columns are required for prediction.")
        return
    target_default = "business_performance" if "business_performance" in candidates else candidates[0]
    target = st.selectbox("Continuous target", candidates, index=candidates.index(target_default))
    features = [column for column in candidates if column != target]
    default_features = [column for column in DEFAULT_PREDICTORS if column in features][:5]
    with st.container(key="prediction-feature-selection"):
        selected = st.multiselect(
            "Predictor features",
            features,
            default=default_features,
            help="Choose the dataset columns the models should use to predict the target.",
        )
    if st.button("Train and evaluate models", type="primary", disabled=not selected):
        try:
            with st.spinner("Training models on a held-out test split…"):
                st.session_state["prediction_result"] = prediction_analysis(frame, target, selected)
        except ValueError as exc:
            st.error(str(exc))
    result = st.session_state.get("prediction_result")
    if result:
        st.caption(
            f"Training records: {result['train_rows']} · Test records: {result['test_rows']} · "
            f"Excluded: {result['excluded']}"
        )
        st.dataframe(result["results"], use_container_width=True, hide_index=True)
        st.warning("This is an optional predictive extension, not the original paper's statistical method.")


def render_reports(frame: pd.DataFrame, source: str, filename: str) -> None:
    st.title("Reports and exports")
    st.download_button(
        "Download analysis report",
        make_report(frame, source, filename).encode("utf-8"),
        file_name="business-analysis-report.md",
        mime="text/markdown",
        type="primary",
    )
    st.download_button(
        "Download active dataset",
        frame.to_csv(index=False).encode("utf-8"),
        file_name=f"cleaned-{filename}",
        mime="text/csv",
    )
    st.markdown(make_report(frame, source, filename))


def main() -> None:
    st.markdown(
        """
        <style>
        :root {
            --page-background: var(--background-color, #f6f8fc);
            --surface: var(--secondary-background-color, #eef2f9);
            --surface-muted: var(--secondary-background-color, #eef2f9);
            --border: #cbd5e1;
            --text: var(--text-color, #17243a);
            --text-muted: var(--text-color, #17243a);
            --sidebar-background: var(--secondary-background-color, #eef2f9);
            --sidebar-text: var(--text-color, #17243a);
            --sidebar-muted: var(--text-color, #17243a);
            --sidebar-hover: var(--background-color, #f6f8fc);
            --sidebar-active: var(--primary-color, #6d28d9);
            --primary: var(--primary-color, #6d28d9);
            --primary-hover: var(--primary-color, #6d28d9);
            --accent: var(--primary-color, #6d28d9);
            --focus: var(--primary-color, #6d28d9);
        }
        .stApp { background: var(--page-background); color: var(--text); }
        .block-container {
            width: 100%;
            max-width: 1440px;
            padding: 2rem clamp(1rem, 3vw, 2.5rem) 3rem;
        }
        h1, h2, h3 { color: var(--text) !important; letter-spacing: -0.025em; }
        h1 { font-size: clamp(1.8rem, 3.2vw, 2.7rem); line-height: 1.15; }
        h2 { font-size: clamp(1.4rem, 2.5vw, 2rem); }
        .stApp p, .stApp label, .stApp [data-testid="stCaptionContainer"] {
            color: var(--text-muted);
        }
        [data-testid="stMarkdownContainer"] strong { color: var(--text); }
        [data-testid="stMetric"] {
            min-height: 112px;
            background: var(--surface);
            padding: 1.1rem 1.2rem;
            border: 1px solid var(--border);
            border-radius: 0.9rem;
            box-shadow: 0 3px 12px rgba(23, 36, 58, 0.045);
        }
        [data-testid="stMetricLabel"] { color: var(--text-muted); }
        [data-testid="stMetricValue"] { color: var(--text); }
        [data-testid="stAlert"] { border-radius: 0.8rem; }
        [data-testid="stPlotlyChart"], [data-testid="stDataFrame"] {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 0.85rem;
            padding: 0.35rem;
            overflow: hidden;
        }
        [data-testid="stDataFrame"] { overflow-x: auto; }
        .stButton > button, .stDownloadButton > button {
            min-height: 2.65rem;
            border-radius: 0.65rem;
            border: 1px solid var(--primary);
            color: #ffffff !important;
            background: var(--primary);
            font-weight: 600;
            transition: transform 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
        }
        .stButton > button:not(:disabled):hover,
        .stDownloadButton > button:not(:disabled):hover {
            border-color: var(--primary-hover);
            color: #ffffff !important;
            background: var(--primary-hover);
            filter: brightness(0.9);
            box-shadow: 0 4px 12px rgba(23, 36, 58, 0.18);
            transform: translateY(-1px);
        }
        .stButton > button[kind="primary"],
        .stDownloadButton > button[kind="primary"] {
            border: 0;
            color: #ffffff !important;
            background: var(--primary) !important;
            box-shadow: 0 4px 12px rgba(23, 36, 58, 0.18);
        }
        .stButton > button[kind="primary"]:hover,
        .stDownloadButton > button[kind="primary"]:hover {
            color: #ffffff !important;
            background: var(--primary-hover) !important;
            filter: brightness(0.9);
            box-shadow: 0 6px 16px rgba(23, 36, 58, 0.24);
        }
        .stButton > button *, .stDownloadButton > button * {
            color: #ffffff !important;
        }
        .stButton > button:disabled, .stDownloadButton > button:disabled {
            border-color: var(--border);
            color: var(--text-muted) !important;
            background: var(--surface-muted) !important;
            box-shadow: none;
            cursor: not-allowed;
        }
        .stButton > button:disabled *, .stDownloadButton > button:disabled * {
            color: var(--text-muted) !important;
        }
        .stButton > button:active, .stDownloadButton > button:active {
            transform: translateY(1px);
        }
        .stButton > button:focus-visible, .stDownloadButton > button:focus-visible,
        input:focus-visible, textarea:focus-visible {
            outline: 3px solid var(--focus);
            outline-offset: 2px;
        }
        [data-baseweb="select"] > div, [data-baseweb="input"] > div,
        [data-testid="stTextInput"] input, [data-testid="stNumberInput"] input {
            border-color: var(--border);
            border-radius: 0.55rem;
            background: var(--surface);
        }
        [data-baseweb="select"] input {
            caret-color: var(--text);
        }
        [data-baseweb="select"]:focus-within > div:first-child {
            outline: 2px solid var(--focus);
            outline-offset: 2px;
        }
        .st-key-prediction-feature-selection {
            margin: 1rem 0 1.25rem;
            padding: 1rem 1rem 0.25rem;
            border: 1px solid var(--primary);
            border-left: 5px solid var(--primary);
            border-radius: 0.85rem;
            background: var(--surface);
        }
        .st-key-prediction-feature-selection label {
            color: var(--primary) !important;
            font-weight: 700;
        }
        .st-key-prediction-feature-selection [data-baseweb="tag"] {
            color: #ffffff;
            background: var(--primary);
            border-radius: 999px;
        }
        .st-key-prediction-feature-selection [data-baseweb="tag"] span {
            color: #ffffff;
        }
        section[data-testid="stSidebar"] {
            min-width: min(250px, 86vw) !important;
            max-width: min(275px, 86vw) !important;
            background: var(--sidebar-background) !important;
        }
        section[data-testid="stSidebar"] > div {
            background: var(--sidebar-background) !important;
        }
        section[data-testid="stSidebar"] h1,
        section[data-testid="stSidebar"] h2,
        section[data-testid="stSidebar"] h3,
        section[data-testid="stSidebar"] [data-testid="stMarkdownContainer"] p,
        section[data-testid="stSidebar"] [data-testid="stMarkdownContainer"] strong {
            color: var(--sidebar-text) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stCaptionContainer"],
        section[data-testid="stSidebar"] [data-testid="stCaptionContainer"] p {
            color: var(--sidebar-muted) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stMetric"] {
            min-height: 0;
            padding: 0.75rem;
            border-color: var(--border);
            box-shadow: none;
        }
        section[data-testid="stSidebar"] [data-testid="stMetricLabel"] {
            color: var(--text-muted) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stMetricValue"] {
            color: var(--text) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] > div[role="radiogroup"] {
            gap: 0.25rem;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] > div[role="radiogroup"] > label {
            padding: 0.55rem 0.7rem;
            border-radius: 0.45rem;
            color: var(--sidebar-text) !important;
            transition: background-color 120ms ease, color 120ms ease;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] > div[role="radiogroup"] > label:hover {
            background: var(--sidebar-hover);
            color: var(--sidebar-text) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] > div[role="radiogroup"] > label:has(input:checked) {
            background: var(--sidebar-active);
            color: #ffffff !important;
            font-weight: 650;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] > div[role="radiogroup"] > label:has(input:checked) p {
            color: #ffffff !important;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] label p {
            color: var(--sidebar-text) !important;
        }
        section[data-testid="stSidebar"] [data-testid="stRadio"] label span {
            color: var(--sidebar-text) !important;
        }
        section[data-testid="stSidebar"] hr {
            border-color: var(--border);
        }
        @media (max-width: 900px) {
            .block-container { padding-top: 1.5rem; }
            [data-testid="stHorizontalBlock"] {
                flex-wrap: wrap;
                gap: 0.8rem;
            }
            [data-testid="stHorizontalBlock"] > [data-testid="column"] {
                flex: 1 1 calc(50% - 0.8rem) !important;
                min-width: calc(50% - 0.8rem) !important;
            }
        }
        @media (max-width: 600px) {
            .block-container { padding: 1.1rem 0.85rem 2rem; }
            [data-testid="stHorizontalBlock"] { gap: 0.65rem; }
            [data-testid="stHorizontalBlock"] > [data-testid="column"] {
                flex: 1 1 100% !important;
                min-width: 100% !important;
            }
            [data-testid="stMetric"] { min-height: 0; padding: 0.9rem 1rem; }
            [data-testid="stPlotlyChart"] { padding: 0; }
            .stButton > button, .stDownloadButton > button { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; }
        }
        </style>
        """,
        unsafe_allow_html=True,
    )
    try:
        frame, source, filename = load_dataset()
    except (OSError, sqlite3.Error, ValueError) as exc:
        st.error(f"Could not load dashboard data: {exc}")
        st.stop()

    with st.sidebar:
        st.markdown("## BusinessData")
        st.caption("Business performance analytics")
        page_options = {
            "🏠  Overview": "Overview",
            "📁  Dataset Upload": "Dataset Upload",
            "🔎  Data Quality": "Data Quality",
            "📊  Big Data Analytics": "Big Data Analytics",
            "💼  Business Performance": "Business Performance",
            "📈  Regression Analysis": "Regression Analysis",
            "🔗  Mediation Analysis": "Mediation Analysis",
            "⚙️  Technology Moderation": "Technology Moderation",
            "✨  Optional ML Prediction": "Optional ML Prediction",
            "📄  Reports": "Reports",
            "ℹ️  Project Documentation": "Project Documentation",
        }
        selected_page = st.radio(
            "Navigation",
            list(page_options),
            format_func=lambda label: label,
            label_visibility="collapsed",
            key="sidebar_navigation",
        )
        page = page_options[selected_page]
        quality = describe_quality(frame)
        st.markdown("---")
        st.caption("ACTIVE DATASET")
        st.markdown(f"**{filename}**")
        st.caption(f"{display_source(source)}")
        status_columns = st.columns(2)
        status_columns[0].metric("Records", f"{quality['rows']:,}")
        status_columns[1].metric(
            "Missing",
            f"{quality['missing_cells'] / max(frame.size, 1) * 100:.1f}%",
        )
        st.download_button(
            "↓  Export current CSV",
            frame.to_csv(index=False).encode("utf-8"),
            file_name=f"cleaned-{filename}",
            mime="text/csv",
            use_container_width=True,
        )
        if is_synthetic_source(source):
            st.info("Sample data is synthetic.")
        else:
            st.warning("Using uploaded data.")

    if page == "Overview":
        render_overview(frame, source, filename)
    elif page == "Dataset Upload":
        render_dataset(frame, source, filename)
    elif page == "Data Quality":
        render_quality(frame)
    elif page == "Big Data Analytics":
        render_big_data(frame)
    elif page == "Business Performance":
        render_correlations(frame)
    elif page == "Regression Analysis":
        render_regression(frame)
    elif page == "Mediation Analysis":
        render_mediation(frame, source)
    elif page == "Technology Moderation":
        render_moderation(frame)
    elif page == "Optional ML Prediction":
        render_prediction(frame)
    elif page == "Reports":
        render_reports(frame, source, filename)
    else:
        st.title("Project documentation")
        st.markdown(
            """
            This dashboard supports exploratory analysis of company-level data. It is motivated by
            research on Big Data volume, variety, velocity, open innovation, technology adoption,
            and business performance.

            - It does not reproduce the published paper's results without its original data and measurement definitions.
            - The built-in sample dataset is synthetic and must not be presented as empirical evidence.
            - Association does not establish causation; model assumptions and study design matter.
            - Missing and nonnumeric analysis values are excluded only from the specific statistic being calculated and are reported.
            """
        )


if __name__ == "__main__":
    main()
