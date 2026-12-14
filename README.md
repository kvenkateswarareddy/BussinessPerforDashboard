# Business Performance Analytics Dashboard

Welcome! This project is a local dashboard for exploring business and company data. This guide explains what the dashboard does, how to start it on Windows, and how to use your own data.

## What the dashboard does

Use the dashboard to:

- View a summary of the active dataset.
- Check for missing values, duplicate rows, and data types.
- Explore Big Data indicators.
- Compare variables using correlation analysis.
- Run regression, mediation, and moderation analyses when the required columns are available.
- Try optional machine-learning predictions.
- Download the active dataset and an analysis report.

The active application is built with Streamlit and lives in the `backend` folder. The React files in `frontend` are an optional prototype; you do not need them to run the dashboard.

## What you need

- Windows 10 or later.
- Python 3.11 or a compatible version.
- A web browser.
- An internet connection the first time you install the Python packages.

## Start the dashboard on Windows

1. Open the project folder in Visual Studio Code:

   ```text
   E:\BusinessPerforDashboard
   ```

2. Select **Terminal → New Terminal**.

3. Change to the backend folder:

   ```powershell
   cd E:\BusinessPerforDashboard\backend
   ```

4. Install the required packages. You only need to do this after the first setup, or if the dependencies change:

   ```powershell
   python -m pip install -r requirements.txt
   ```

5. Start the dashboard:

   ```powershell
   python -m streamlit run app.py
   ```

6. Wait for Streamlit to display a **Local URL**, usually `http://localhost:8501`, then open that address in your browser.

Keep the terminal open while using the dashboard. To stop it, return to the terminal and press **Ctrl+C**.

### If Windows says “Python was not found”

Windows may not recognize the `python` command even when Python is installed. If you have the Visual Studio Python installation used for this project, run these commands from the `backend` folder:

```powershell
& "C:\Program Files\Microsoft Visual Studio\2022\Community\Common7\IDE\CommonExtensions\Microsoft\VC\SecurityIssueAnalysis\python\python.exe" -m pip install -r requirements.txt
& "C:\Program Files\Microsoft Visual Studio\2022\Community\Common7\IDE\CommonExtensions\Microsoft\VC\SecurityIssueAnalysis\python\python.exe" -m streamlit run app.py
```

If that Python file does not exist on your computer, install Python from [python.org](https://www.python.org/downloads/). During installation, enable the option to add Python to PATH. Then close and reopen the VS Code terminal and try the regular commands above.

## Use the dashboard

Choose a page from the navigation menu on the left. On a narrow screen, the sidebar may start closed; select the arrow in the top-left corner to open it.

On the **Dataset Upload** page, you can load one of five built-in industry examples or upload your own CSV. Loading or uploading data replaces the active dataset used by the dashboard. Use the export buttons to download the current dataset or a report.

### Important note about sample data

The built-in datasets are synthetic examples created for demonstration. They are **not real company records, live data feeds, or research results**. A real public dataset can be uploaded, but the available analyses depend on its columns. For example, business-performance analysis needs a suitable outcome column.

### CSV upload requirements

Uploaded files must:

- Be CSV files encoded as UTF-8.
- Be no larger than 10 MB.
- Contain no more than 100,000 rows or 200 columns.
- Have column names that are non-empty and unique.

The dashboard reports missing values; it does not silently fill them in or remove those records from the original dataset.

The active dataset is stored locally in `backend\business_dashboard.db`. The file is created the first time the dashboard runs. Keep it if you want to retain the selected or uploaded dataset between runs.

## Run the tests

Open a terminal, change to the backend folder, and run:

```powershell
cd E:\BusinessPerforDashboard\backend
python -m pytest -q
```

If the `python` command is not recognized, use the full Python path shown in [If Windows says “Python was not found”](#if-windows-says-python-was-not-found).

## Project files

- `backend\app.py` — Streamlit pages, navigation, dataset handling, and report downloads.
- `backend\app\analytics.py` — CSV validation and statistical analysis functions.
- `backend\app\data\` — Initial demo data and five synthetic industry example files.
- `backend\tests\` — Automated tests for data validation and analysis.
- `backend\requirements.txt` — Python packages required by the Streamlit dashboard.
- `backend\.streamlit\config.toml` — Dashboard theme settings.
- `frontend\` — Optional React prototype, separate from the active Streamlit dashboard.

## Please keep in mind

The analyses are exploratory. Correlation and regression results do not prove that one factor caused another. Before relying on results in a report or business decision, check that the data is appropriate, the variables are understood, and the analysis assumptions make sense.
