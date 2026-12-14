from pathlib import Path

import pytest
import pandas as pd

from app.analytics import (
    correlation_analysis,
    describe_quality,
    mediation_analysis,
    moderation_analysis,
    parse_csv,
    regression_analysis,
)


def test_csv_parser_rejects_duplicate_headers_and_bad_rows():
    with pytest.raises(ValueError, match="unique"):
        parse_csv(b"metric, metric\n1,2\n")
    with pytest.raises(ValueError, match="row 2"):
        parse_csv(b"metric,other\n1\n")


def test_csv_parser_preserves_missing_cells_and_rejects_infinity():
    frame = parse_csv(b"outcome,predictor\n1,2\n,3\n")
    assert pd.isna(frame.loc[1, "outcome"])
    with pytest.raises(ValueError, match="infinite"):
        parse_csv(b"outcome,predictor\n1,inf\n")


def test_builtin_industry_samples_are_valid_dashboard_csvs():
    sample_dir = Path("app/data")
    sample_files = sorted(sample_dir.glob("*_performance.csv"))
    assert len(sample_files) == 5

    expected_columns = {
        "company_id",
        "business_performance",
        "big_data_volume",
        "big_data_variety",
        "big_data_velocity",
        "open_innovation",
        "digital_technology_adoption",
        "profit_margin",
        "sales_growth",
    }
    for sample_file in sample_files:
        frame = parse_csv(sample_file.read_bytes())
        assert len(frame) == 12
        assert set(frame.columns) == expected_columns


def test_quality_reports_missing_values_and_duplicates():
    frame = pd.DataFrame({"value": [1, 1, None], "label": ["a", "a", "b"]})
    quality = describe_quality(frame)
    assert quality["missing_cells"] == 1
    assert quality["duplicate_rows"] == 1


def test_regression_provides_confidence_intervals():
    frame = pd.DataFrame(
        {
            "outcome": [2, 4, 6, 8, 10, 12],
            "predictor": [1, 2, 3, 4, 5, 6],
        }
    )
    result = regression_analysis(frame, "outcome", ["predictor"])
    assert result["n"] == 6
    assert result["coefficients"].iloc[0]["95% CI low"] <= result["coefficients"].iloc[0]["95% CI high"]


def test_correlation_includes_pearson_and_spearman():
    frame = pd.DataFrame({"outcome": [1, 2, 3, 4], "predictor": [4, 3, 2, 1]})
    result = correlation_analysis(frame, "outcome", ["predictor"])
    assert result.loc[0, "Pearson r"] == pytest.approx(-1)
    assert result.loc[0, "Spearman rho"] == pytest.approx(-1)


def test_mediation_bootstrap_is_reproducible():
    frame = pd.DataFrame(
        {
            "x": range(1, 16),
            "m": [2, 4, 3, 7, 8, 10, 9, 13, 14, 15, 18, 17, 20, 21, 23],
            "y": [3, 5, 5, 8, 9, 11, 12, 14, 16, 17, 18, 20, 23, 24, 26],
        }
    )
    first = mediation_analysis(frame, "x", "m", "y", bootstraps=100, seed=12)
    second = mediation_analysis(frame, "x", "m", "y", bootstraps=100, seed=12)
    assert first == second
    assert first["indirect_ci_low"] <= first["indirect_ci_high"]


def test_moderation_returns_interaction_estimate():
    frame = pd.DataFrame(
        {
            "x": range(1, 11),
            "z": [3, 5, 2, 8, 7, 10, 4, 9, 6, 12],
            "y": [4, 7, 5, 11, 13, 17, 11, 21, 19, 27],
        }
    )
    result = moderation_analysis(frame, "x", "z", "y")
    assert "Interaction" in result["coefficients"]["Variable"].tolist()


def test_streamlit_sidebar_renders_compact_navigation():
    from pathlib import Path

    from streamlit.testing.v1 import AppTest

    app = AppTest.from_file("app.py").run(timeout=30)
    assert not app.exception
    sidebar_source = Path("app.py").read_text(encoding="utf-8")
    assert 'st.radio(' in sidebar_source
    assert '"🏠  Overview": "Overview"' in sidebar_source
    assert '"📄  Reports": "Reports"' in sidebar_source
