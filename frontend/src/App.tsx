import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Info,
  LayoutDashboard,
  LineChart,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Workflow,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type NavKey =
  | 'Overview'
  | 'Dataset Upload'
  | 'Data Quality'
  | 'Big Data Analytics'
  | 'Business Performance'
  | 'Regression Analysis'
  | 'Mediation Analysis'
  | 'Technology Moderation'
  | 'Optional ML Prediction'
  | 'Reports'
  | 'Project Documentation';

type OverviewData = {
  record_count: number;
  average_business_performance: number | null;
  average_big_data_volume: number | null;
  average_big_data_variety: number | null;
  average_big_data_velocity: number | null;
  average_digital_technology_adoption: number | null;
  average_open_innovation: number | null;
  missing_percentage: number;
  quality_status: string;
  dataset_source: string;
  dataset_name: string;
};

type DataQualityData = {
  columns: string[];
  missing_values: Record<string, number>;
  duplicate_rows: number;
  invalid_numeric: Record<string, number>;
  row_count: number;
  data_types: Record<string, string>;
  notes: string[];
};

type BigDataAnalysis = {
  metrics: Record<string, { mean?: number | null; median?: number | null; std?: number | null; min?: number | null; max?: number | null; missing?: number; status?: string }>;
  columns: string[];
};

type BusinessPerformanceData = {
  outcome: string | null;
  predictors: string[];
  correlations: Array<{
    variable: string;
    pearson?: number;
    p_value?: number;
    spearman?: number;
    spearman_p_value?: number;
    status?: string;
  }>;
};

type RegressionData = {
  status: string;
  message?: string;
  outcome?: string;
  predictors?: string[];
  summary?: {
    r_squared: number;
    adjusted_r_squared: number;
    aic: number;
    bic: number;
  };
  coefficients?: Array<{ variable: string; coef: number; std_err: number; p_value: number; ci_low: number; ci_high: number }>;
  warnings?: string[];
  vif?: Array<{ variable: string; vif: number }>;
  residuals?: {
    mean: number;
    std: number;
    max_abs: number;
  };
};

type MediationData = {
  status: string;
  message?: string;
  predictor?: string;
  mediator?: string;
  outcome?: string;
  effects?: {
    a_path: number;
    b_path: number;
    direct: number;
    indirect: number;
    total: number;
    indirect_ci_low: number;
    indirect_ci_high: number;
  };
  warnings?: string[];
};

type ModerationData = {
  status: string;
  message?: string;
  predictor?: string;
  moderator?: string;
  outcome?: string;
  coefficients?: Array<{ variable: string; coef: number; p_value: number }>;
  warnings?: string[];
  interpretation?: string;
};

type MLData = {
  status: string;
  message?: string;
  target?: string;
  features?: string[];
  results?: Array<{ model: string; mae: number; r2: number }>;
  note?: string;
};

type PreviewResult = {
  columns: string[];
  rows: Array<Record<string, unknown>>;
};

const navItems: { key: NavKey; icon: typeof LayoutDashboard }[] = [
  { key: 'Overview', icon: LayoutDashboard },
  { key: 'Dataset Upload', icon: UploadCloud },
  { key: 'Data Quality', icon: Database },
  { key: 'Big Data Analytics', icon: BarChart3 },
  { key: 'Business Performance', icon: Briefcase },
  { key: 'Regression Analysis', icon: LineChart },
  { key: 'Mediation Analysis', icon: Workflow },
  { key: 'Technology Moderation', icon: Sparkles },
  { key: 'Optional ML Prediction', icon: Activity },
  { key: 'Reports', icon: FileText },
  { key: 'Project Documentation', icon: Info },
];

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Request failed for ${url}: ${response.statusText}`);
  }
  return response.json() as Promise<T>;
}

function App() {
  const [activeSection, setActiveSection] = useState<NavKey>('Overview');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [dataQuality, setDataQuality] = useState<DataQualityData | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [bigData, setBigData] = useState<BigDataAnalysis | null>(null);
  const [businessPerformance, setBusinessPerformance] = useState<BusinessPerformanceData | null>(null);
  const [regression, setRegression] = useState<RegressionData | null>(null);
  const [mediation, setMediation] = useState<MediationData | null>(null);
  const [moderation, setModeration] = useState<ModerationData | null>(null);
  const [ml, setML] = useState<MLData | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string>('');
  const [selectedOutcome, setSelectedOutcome] = useState('business_performance');
  const [selectedPredictors, setSelectedPredictors] = useState<string[]>([]);
  const [isRunningAnalysis, setIsRunningAnalysis] = useState(false);
  const [mediationPredictor, setMediationPredictor] = useState('big_data_volume');
  const [mediationMediator, setMediationMediator] = useState('open_innovation');
  const [mediationOutcome, setMediationOutcome] = useState('business_performance');
  const [moderationPredictor, setModerationPredictor] = useState('big_data_volume');
  const [moderationModerator, setModerationModerator] = useState('digital_technology_adoption');
  const [moderationOutcome, setModerationOutcome] = useState('business_performance');
  const [isRunningMediation, setIsRunningMediation] = useState(false);
  const [isRunningModeration, setIsRunningModeration] = useState(false);
  const [isRunningML, setIsRunningML] = useState(false);

  const loadDashboard = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [
        overviewResult,
        qualityResult,
        previewResult,
        bigDataResult,
        businessPerformanceResult,
        regressionResult,
      ] = await Promise.allSettled([
        fetchJson<OverviewData>('/api/overview'),
        fetchJson<DataQualityData>('/api/data-quality'),
        fetchJson<PreviewResult>('/api/preview'),
        fetchJson<BigDataAnalysis>('/api/analysis/big-data'),
        fetchJson<BusinessPerformanceData>('/api/analysis/business-performance'),
        fetchJson<RegressionData>('/api/analysis/regression'),
      ]);

      if (overviewResult.status === 'rejected') {
        throw overviewResult.reason;
      }
      setOverview(overviewResult.value);
      const unavailableViews: string[] = [];
      if (qualityResult.status === 'fulfilled') setDataQuality(qualityResult.value);
      else unavailableViews.push('data quality');
      if (previewResult.status === 'fulfilled') setPreview(previewResult.value);
      else unavailableViews.push('dataset preview');
      if (bigDataResult.status === 'fulfilled') setBigData(bigDataResult.value);
      else unavailableViews.push('Big Data analytics');
      if (businessPerformanceResult.status === 'fulfilled') setBusinessPerformance(businessPerformanceResult.value);
      else unavailableViews.push('correlation analysis');
      if (regressionResult.status === 'fulfilled') setRegression(regressionResult.value);
      else unavailableViews.push('regression analysis');
      setMediation(null);
      setModeration(null);
      setML(null);
      if (qualityResult.status === 'rejected') {
        throw qualityResult.reason;
      }
      const qualityData = qualityResult.value;
      const nextOutcome = qualityData.columns.includes(selectedOutcome)
        ? selectedOutcome
        : qualityData.columns.includes('business_performance')
          ? 'business_performance'
          : qualityData.columns[0] ?? '';
      setSelectedOutcome(nextOutcome);
      setSelectedPredictors((current) => {
        const valid = current.filter((column) => qualityData.columns.includes(column) && column !== nextOutcome);
        return valid.length > 0
          ? valid
          : qualityData.columns.filter((column) => column !== nextOutcome && column !== 'company_id').slice(0, 5);
      });
      const mediationPredictorDefault = qualityData.columns.includes('big_data_volume')
        ? 'big_data_volume'
        : qualityData.columns[0] ?? '';
      const mediationMediatorDefault = qualityData.columns.includes('open_innovation')
        ? 'open_innovation'
        : qualityData.columns.find((column) => column !== mediationPredictorDefault && column !== nextOutcome) ?? '';
      setMediationPredictor((current) => qualityData.columns.includes(current) ? current : mediationPredictorDefault);
      setMediationMediator((current) => qualityData.columns.includes(current) ? current : mediationMediatorDefault);
      setMediationOutcome((current) => qualityData.columns.includes(current) ? current : nextOutcome);
      const moderationPredictorDefault = qualityData.columns.includes('big_data_volume')
        ? 'big_data_volume'
        : qualityData.columns[0] ?? '';
      const moderationModeratorDefault = qualityData.columns.includes('digital_technology_adoption')
        ? 'digital_technology_adoption'
        : qualityData.columns.find((column) => column !== moderationPredictorDefault && column !== nextOutcome) ?? '';
      setModerationPredictor((current) => qualityData.columns.includes(current) ? current : moderationPredictorDefault);
      setModerationModerator((current) => qualityData.columns.includes(current) ? current : moderationModeratorDefault);
      setModerationOutcome((current) => qualityData.columns.includes(current) ? current : nextOutcome);
      if (unavailableViews.length > 0) {
        setError(`Some analyses could not be loaded: ${unavailableViews.join(', ')}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const runRegression = async () => {
    try {
      setIsRunningAnalysis(true);
      setError(null);
      const response = await fetch('/api/analysis/regression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ outcome: selectedOutcome, predictors: selectedPredictors }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.detail || 'Regression analysis failed.');
      }
      setRegression(result as RegressionData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regression analysis failed.');
    } finally {
      setIsRunningAnalysis(false);
    }
  };

  const postAnalysis = async <T,>(url: string, payload: Record<string, unknown>): Promise<T> => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.detail || 'Analysis request failed.');
    }
    return result as T;
  };

  const runMediation = async () => {
    try {
      setIsRunningMediation(true);
      setError(null);
      setMediation(await postAnalysis<MediationData>('/api/analysis/mediation', {
        predictor: mediationPredictor,
        mediator: mediationMediator,
        outcome: mediationOutcome,
        bootstraps: 1_000,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mediation analysis failed.');
    } finally {
      setIsRunningMediation(false);
    }
  };

  const runModeration = async () => {
    try {
      setIsRunningModeration(true);
      setError(null);
      setModeration(await postAnalysis<ModerationData>('/api/analysis/moderation', {
        predictor: moderationPredictor,
        moderator: moderationModerator,
        outcome: moderationOutcome,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation analysis failed.');
    } finally {
      setIsRunningModeration(false);
    }
  };

  const runML = async () => {
    try {
      setIsRunningML(true);
      setError(null);
      setML(await fetchJson<MLData>('/api/analysis/ml'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction analysis failed.');
    } finally {
      setIsRunningML(false);
    }
  };

  const indicatorProfile = [
    { name: 'Volume', value: overview?.average_big_data_volume, fill: '#3b82f6' },
    { name: 'Variety', value: overview?.average_big_data_variety, fill: '#8b5cf6' },
    { name: 'Velocity', value: overview?.average_big_data_velocity, fill: '#14b8a6' },
    { name: 'Innovation', value: overview?.average_open_innovation, fill: '#f59e0b' },
    { name: 'Technology', value: overview?.average_digital_technology_adoption, fill: '#ef4444' },
  ].filter((item): item is { name: string; value: number; fill: string } => item.value !== null && item.value !== undefined);
  const performanceRecords = (preview?.rows ?? [])
    .map((row, index) => ({
      record: String(row.company_id ?? index + 1),
      performance: Number(row.business_performance),
    }))
    .filter((row) => Number.isFinite(row.performance));
  const qualitySummary = [
    { name: 'Rows analyzed', value: dataQuality?.row_count ?? 0 },
    { name: 'Columns', value: dataQuality?.columns.length ?? 0 },
    { name: 'Duplicate rows', value: dataQuality?.duplicate_rows ?? 0 },
    {
      name: 'Missing cells',
      value: Object.values(dataQuality?.missing_values ?? {}).reduce((total, count) => total + count, 0),
    },
    { name: 'Missing data', value: `${overview?.missing_percentage ?? 0}%` },
  ];

  const renderOverview = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Executive dashboard</p>
          <h2>Business performance overview</h2>
        </div>
        <span className="pill success">{overview?.quality_status ?? 'Loading...'}</span>
      </div>

      <div className="kpi-grid">
        <MetricCard
          title="Total records"
          value={overview ? overview.record_count.toLocaleString() : '—'}
          detail="Rows available in current dataset"
          accent="blue"
          icon={<Database size={20} />}
        />
        <MetricCard
          title="Avg business performance"
          value={overview?.average_business_performance != null ? overview.average_business_performance.toFixed(1) : 'Not available'}
          detail="Mean business performance score"
          accent="purple"
          icon={<Briefcase size={20} />}
        />
        <MetricCard
          title="Avg Big Data volume"
          value={overview?.average_big_data_volume != null ? overview.average_big_data_volume.toFixed(1) : 'Not available'}
          detail="Mean volume score"
          accent="green"
          icon={<BarChart3 size={20} />}
        />
        <MetricCard
          title="Missing percentage"
          value={overview ? `${overview.missing_percentage.toFixed(1)}%` : '—'}
          detail="Data completeness"
          accent="amber"
          icon={<AlertTriangle size={20} />}
        />
      </div>

      <div className="chart-grid two-up">
        <div className="panel">
          <div className="panel-header">
            <h3>Key indicator profile</h3>
            <span className="pill neutral">{overview?.dataset_source ?? 'Synthetic demo data'}</span>
          </div>
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={indicatorProfile}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {indicatorProfile.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3>Performance in dataset preview</h3>
            <span className="pill blue">First {performanceRecords.length} records</span>
          </div>
          <div style={{ width: '100%', height: 280 }}>
            {performanceRecords.length > 0 ? (
              <ResponsiveContainer>
                <AreaChart data={performanceRecords}>
                  <defs>
                    <linearGradient id="performanceFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="record" />
                  <YAxis />
                  <Tooltip />
                  <Area dataKey="performance" stroke="#4f46e5" strokeWidth={3} fill="url(#performanceFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState message="No business_performance field is available to chart." />
            )}
          </div>
        </div>
      </div>

      <div className="insights-grid">
        <div className="panel">
          <div className="panel-header">
            <h3>Important findings</h3>
            <ShieldCheck size={18} />
          </div>
          <ul className="finding-list">
            <li>Use the uploaded or synthetic dataset to compare business outcomes against Big Data indicators.</li>
            <li>Regression, mediation, and moderation analyses are only shown when the required variables exist.</li>
            <li>Results may reflect association, not causation, and should be evaluated with domain knowledge.</li>
          </ul>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3>Data quality summary</h3>
            <CheckCircle2 size={18} />
          </div>
          <div className="stat-stack">
            {qualitySummary.map((item) => (
              <div key={item.name} className="mini-stat">
                <span>{item.name}</span>
                <strong>{typeof item.value === 'number' ? item.value.toLocaleString(undefined, { maximumFractionDigits: 1 }) : item.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );

  const renderUpload = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Dataset management</p>
          <h2>Upload and prepare CSV data</h2>
        </div>
      </div>

      <div className="panel upload-panel">
        <input
          type="file"
          accept=".csv"
          id="csv-upload"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (!file.name.toLowerCase().endsWith('.csv')) {
              setUploadMessage('Only CSV files are supported.');
              return;
            }
            const form = new FormData();
            form.append('file', file);
            try {
              const response = await fetch('/api/upload', { method: 'POST', body: form });
              const payload = await response.json();
              if (!response.ok) {
                throw new Error(payload.detail || 'Upload failed');
              }
              setUploadMessage(`Uploaded ${payload.filename} with ${payload.rows} rows.`);
              await loadDashboard();
            } catch (error) {
              setUploadMessage(error instanceof Error ? error.message : 'CSV upload failed.');
            }
          }}
        />
        <label htmlFor="csv-upload" className="upload-button">
          <UploadCloud size={18} />
          Select CSV file
        </label>
        {uploadMessage ? <p className="upload-status">{uploadMessage}</p> : null}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h3>Dataset preview</h3>
        </div>
        {preview ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {preview.columns.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 6).map((row, index) => (
                  <tr key={index}>
                    {preview.columns.map((col) => (
                      <td key={`${col}-${index}`}>{String(row[col] ?? '—')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message="No dataset preview available yet." />
        )}
      </div>
    </section>
  );

  const renderDataQuality = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Data quality</p>
          <h2>Data integrity and validation</h2>
        </div>
      </div>

      <div className="stats-grid">
        <div className="panel">
          <div className="panel-header"><h3>Overview</h3></div>
          <div className="stat-stack">
            <div className="mini-stat"><span>Rows</span><strong>{dataQuality?.row_count ?? 0}</strong></div>
            <div className="mini-stat"><span>Columns</span><strong>{dataQuality?.columns.length ?? 0}</strong></div>
            <div className="mini-stat"><span>Duplicate rows</span><strong>{dataQuality?.duplicate_rows ?? 0}</strong></div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-header"><h3>Missing values</h3></div>
          <div className="list-stack">
            {dataQuality && Object.entries(dataQuality.missing_values).length > 0 ? (
              Object.entries(dataQuality.missing_values).map(([key, value]) => (
                <div className="list-row" key={key}><span>{key}</span><strong>{value}</strong></div>
              ))
            ) : (
              <p className="muted">No missing values detected.</p>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3>Detected errors</h3></div>
        <div className="list-stack">
          {dataQuality && Object.entries(dataQuality.invalid_numeric).length > 0 ? (
            Object.entries(dataQuality.invalid_numeric).map(([key, value]) => (
              <div className="list-row" key={key}><span>{key}</span><strong>{value}</strong></div>
            ))
          ) : (
            <p className="muted">No invalid numeric values were detected in the current dataset.</p>
          )}
        </div>
      </div>
    </section>
  );

  const renderBigData = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Big Data analytics</p>
          <h2>Volume, variety, and velocity</h2>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3>Descriptive statistics</h3></div>
        {bigData ? (
          <div className="stats-grid">
            {Object.entries(bigData.metrics).map(([metric, values]) => (
              <div key={metric} className="analysis-card">
                <h4>{metric.replace(/_/g, ' ')}</h4>
                {typeof values.status === 'string' ? (
                  <p className="muted">{values.status}</p>
                ) : (
                  <div className="mini-stat-line">
                    <span>Mean</span><strong>{values.mean?.toFixed(2) ?? '—'}</strong>
                    <span>Median</span><strong>{values.median?.toFixed(2) ?? '—'}</strong>
                    <span>Std</span><strong>{values.std?.toFixed(2) ?? '—'}</strong>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState message="Big Data metrics could not be calculated." />
        )}
      </div>
    </section>
  );

  const renderBusinessPerformance = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Business performance</p>
          <h2>Outcome and predictor relationships</h2>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3>Correlation analysis</h3></div>
        {businessPerformance && businessPerformance.correlations.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Variable</th><th>Pearson r</th><th>Pearson p</th><th>Spearman ρ</th><th>Spearman p</th></tr>
              </thead>
              <tbody>
                {businessPerformance.correlations.map((row) => (
                  <tr key={row.variable}>
                    <td>{row.variable}</td>
                    {row.status ? (
                      <td colSpan={4} className="muted">{row.status}</td>
                    ) : (
                      <>
                        <td>{row.pearson?.toFixed(3) ?? '—'}</td>
                        <td>{row.p_value?.toFixed(3) ?? '—'}</td>
                        <td>{row.spearman?.toFixed(3) ?? '—'}</td>
                        <td>{row.spearman_p_value?.toFixed(3) ?? '—'}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message="Business performance relationships are unavailable for this dataset." />
        )}
      </div>
    </section>
  );

  const renderRegression = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Regression analysis</p>
          <h2>Ordinary least squares diagnostics</h2>
        </div>
      </div>

      <div className="panel analysis-controls">
        <label>
          Outcome
          <select value={selectedOutcome} onChange={(event) => setSelectedOutcome(event.target.value)}>
            {dataQuality?.columns.map((column) => <option key={column} value={column}>{column}</option>)}
          </select>
        </label>
        <label>
          Predictors (Ctrl/Cmd-click to select multiple)
          <select
            multiple
            size={Math.min(Math.max(dataQuality?.columns.length ?? 3, 3), 7)}
            value={selectedPredictors}
            onChange={(event) => setSelectedPredictors(Array.from(event.target.selectedOptions, (option) => option.value))}
          >
            {dataQuality?.columns.filter((column) => column !== selectedOutcome).map((column) => (
              <option key={column} value={column}>{column}</option>
            ))}
          </select>
        </label>
        <button type="button" className="upload-button" disabled={isRunningAnalysis || selectedPredictors.length === 0} onClick={() => void runRegression()}>
          {isRunningAnalysis ? 'Running analysis…' : 'Run regression'}
        </button>
      </div>

      {regression && regression.status === 'available' ? (
        <>
          <div className="kpi-grid compact">
            <MetricCard title="R-squared" value={String(regression.summary?.r_squared ?? '—')} detail="Model fit" accent="blue" icon={<ArrowUpRight size={20} />} />
            <MetricCard title="Adjusted R²" value={String(regression.summary?.adjusted_r_squared ?? '—')} detail="Adjusted fit" accent="purple" icon={<ArrowUpRight size={20} />} />
            <MetricCard title="Residual std" value={String(regression.residuals?.std ?? '—')} detail="Residual dispersion" accent="green" icon={<Activity size={20} />} />
          </div>

          <div className="panel">
            <div className="panel-header"><h3>Coefficients</h3></div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Variable</th><th>Coefficient</th><th>Standard error</th><th>95% CI</th><th>p-value</th></tr>
                </thead>
                <tbody>
                  {regression.coefficients?.map((row) => (
                    <tr key={row.variable}><td>{row.variable}</td><td>{row.coef.toFixed(3)}</td><td>{row.std_err.toFixed(3)}</td><td>[{row.ci_low.toFixed(3)}, {row.ci_high.toFixed(3)}]</td><td>{row.p_value.toFixed(3)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {regression.warnings && regression.warnings.length > 0 ? (
            <div className="panel">
              <div className="panel-header"><h3>Model warnings</h3></div>
              <ul className="finding-list">{regression.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            </div>
          ) : null}
        </>
      ) : (
        <EmptyState message={regression?.message ?? 'Choose an outcome and one or more predictors, then run the analysis.'} />
      )}
    </section>
  );

  const renderMediation = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Mediation analysis</p>
          <h2>Indirect effects</h2>
        </div>
      </div>

      <div className="panel analysis-controls">
        <VariableSelector label="Predictor" value={mediationPredictor} options={dataQuality?.columns ?? []} onChange={setMediationPredictor} />
        <VariableSelector label="Mediator" value={mediationMediator} options={dataQuality?.columns ?? []} onChange={setMediationMediator} />
        <VariableSelector label="Outcome" value={mediationOutcome} options={dataQuality?.columns ?? []} onChange={setMediationOutcome} />
        <button
          type="button"
          className="upload-button"
          disabled={isRunningMediation || new Set([mediationPredictor, mediationMediator, mediationOutcome]).size !== 3}
          onClick={() => void runMediation()}
        >
          {isRunningMediation ? 'Bootstrapping…' : 'Run mediation'}
        </button>
      </div>

      {mediation && mediation.status === 'available' ? (
        <div className="panel">
          <div className="panel-header"><h3>Direct, indirect, and total effects</h3></div>
          <div className="stats-grid">
            <div className="analysis-card"><h4>Path a</h4><p>{mediation.effects?.a_path.toFixed(3)}</p></div>
            <div className="analysis-card"><h4>Path b</h4><p>{mediation.effects?.b_path.toFixed(3)}</p></div>
            <div className="analysis-card"><h4>Direct</h4><p>{mediation.effects?.direct.toFixed(3)}</p></div>
            <div className="analysis-card"><h4>Indirect</h4><p>{mediation.effects?.indirect.toFixed(3)}</p></div>
            <div className="analysis-card"><h4>Total</h4><p>{mediation.effects?.total.toFixed(3)}</p></div>
          </div>
          <p className="muted mt-16">
            Bootstrap 95% confidence interval for the indirect effect: [{mediation.effects?.indirect_ci_low.toFixed(3)}, {mediation.effects?.indirect_ci_high.toFixed(3)}].
            This interval does not establish causal mediation.
          </p>
          {mediation.warnings && mediation.warnings.length > 0 ? (
            <ul className="finding-list mt-16">{mediation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          ) : null}
        </div>
      ) : (
        <EmptyState message={mediation?.message ?? 'Choose three distinct variables, then run mediation analysis.'} />
      )}
    </section>
  );

  const renderModeration = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Technology moderation</p>
          <h2>Interaction effects</h2>
        </div>
      </div>

      <div className="panel analysis-controls">
        <VariableSelector label="Predictor" value={moderationPredictor} options={dataQuality?.columns ?? []} onChange={setModerationPredictor} />
        <VariableSelector label="Moderator" value={moderationModerator} options={dataQuality?.columns ?? []} onChange={setModerationModerator} />
        <VariableSelector label="Outcome" value={moderationOutcome} options={dataQuality?.columns ?? []} onChange={setModerationOutcome} />
        <button
          type="button"
          className="upload-button"
          disabled={isRunningModeration || new Set([moderationPredictor, moderationModerator, moderationOutcome]).size !== 3}
          onClick={() => void runModeration()}
        >
          {isRunningModeration ? 'Running analysis…' : 'Run moderation'}
        </button>
      </div>

      {moderation && moderation.status === 'available' ? (
        <div className="panel">
          <div className="panel-header"><h3>Interaction coefficient estimates</h3></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Variable</th><th>Coefficient</th><th>p-value</th></tr>
              </thead>
              <tbody>
                {moderation.coefficients?.map((row) => (
                  <tr key={row.variable}><td>{row.variable}</td><td>{row.coef.toFixed(3)}</td><td>{row.p_value.toFixed(3)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted mt-16">{moderation.interpretation}</p>
          {moderation.warnings && moderation.warnings.length > 0 ? (
            <ul className="finding-list mt-16">{moderation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          ) : null}
        </div>
      ) : (
        <EmptyState message={moderation?.message ?? 'Choose three distinct variables, then run moderation analysis.'} />
      )}
    </section>
  );

  const renderML = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Optional ML prediction</p>
          <h2>Predictive model extension</h2>
        </div>
      </div>

      <div className="panel analysis-controls">
        <p className="muted">Run this optional model only when the current dataset has enough suitable records.</p>
        <button type="button" className="upload-button" disabled={isRunningML} onClick={() => void runML()}>
          {isRunningML ? 'Training models…' : 'Run prediction models'}
        </button>
      </div>

      {ml && ml.status === 'available' ? (
        <div className="panel">
          <div className="panel-header"><h3>Regression benchmark</h3></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Model</th><th>MAE</th><th>R²</th></tr>
              </thead>
              <tbody>
                {ml.results?.map((row) => (
                  <tr key={row.model}><td>{row.model}</td><td>{row.mae.toFixed(3)}</td><td>{row.r2.toFixed(3)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted mt-16">{ml.note}</p>
        </div>
      ) : (
        <EmptyState message={ml?.message ?? 'Machine-learning prediction is unavailable because the dataset lacks a valid target variable.'} />
      )}
    </section>
  );

  const renderReports = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Reports and exports</p>
          <h2>Summary narrative</h2>
        </div>
      </div>

      <div className="panel report-card">
        <div className="panel-header">
          <h3>Analysis report</h3>
          <a className="outline-button" href="/api/dataset/cleaned.csv"><Download size={16} /> Download CSV</a>
        </div>
        <div className="report-body">
          <p>
            This dashboard reviewed {overview?.record_count ?? 0} records and reported a missing data rate of {overview?.missing_percentage.toFixed(1) ?? '0.0'}%.
            The dataset source is currently identified as {overview?.dataset_source ?? 'Synthetic demo data'} and should be interpreted as exploratory evidence only.
          </p>
          <p>
            The analysis includes descriptive statistics for Big Data volume, variety, and velocity, checks for business outcome relationships, and optional regression, mediation, moderation, and machine-learning views when the dataset supports them.
          </p>
          <p>
            Important caveat: statistical association does not imply causation, and synthetic data must not be presented as empirical findings from the underlying paper.
          </p>
        </div>
      </div>
    </section>
  );

  const renderDocumentation = () => (
    <section className="page-section">
      <div className="section-header">
        <div>
          <p className="eyebrow">Project documentation</p>
          <h2>Research and methodological guidance</h2>
        </div>
      </div>

      <div className="documentation-grid">
        <div className="panel">
          <h3>Scope</h3>
          <p className="muted">This dashboard is designed to support a research-aligned analytics workflow for business performance, Big Data practices, open innovation, and digital technology adoption.</p>
        </div>
        <div className="panel">
          <h3>Important caveat</h3>
          <p className="muted">The project does not claim to reproduce paper results without the original dataset and correctly measured variables; synthetic values are for interface demonstration only.</p>
        </div>
        <div className="panel">
          <h3>Method notes</h3>
          <p className="muted">Regression analyses should be interpreted with checks for linearity, homoscedasticity, residual diagnostics, and multicollinearity, while mediation and moderation analyses require established theory and valid measures.</p>
        </div>
      </div>
    </section>
  );

  const sectionContent: Record<NavKey, JSX.Element> = {
    Overview: renderOverview(),
    'Dataset Upload': renderUpload(),
    'Data Quality': renderDataQuality(),
    'Big Data Analytics': renderBigData(),
    'Business Performance': renderBusinessPerformance(),
    'Regression Analysis': renderRegression(),
    'Mediation Analysis': renderMediation(),
    'Technology Moderation': renderModeration(),
    'Optional ML Prediction': renderML(),
    Reports: renderReports(),
    'Project Documentation': renderDocumentation(),
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-wrap">
          <div className="brand-mark">BD</div>
          <div>
            <p className="brand-name">BusinessData</p>
            <small>Analytics Suite</small>
          </div>
        </div>

        <nav className="nav-menu">
          {navItems.map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={activeSection === key ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveSection(key)}
            >
              <Icon size={16} />
              <span>{key}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <p className="eyebrow">Master's project dashboard</p>
            <h1>Big Data and Business Performance Analytics Dashboard</h1>
          </div>
          <div className="topbar-actions">
            <span className="pill neutral">{overview?.dataset_source ?? 'Synthetic demo data'}</span>
            <a className="outline-button" href="/api/report/download"><Download size={16} /> Export report</a>
          </div>
        </header>

        {error ? (
          <div className="error-banner">{error}</div>
        ) : null}

        {isLoading ? (
          <div className="loading-state">Loading dashboard data…</div>
        ) : (
          sectionContent[activeSection]
        )}
      </main>
    </div>
  );
}

type MetricCardProps = {
  title: string;
  value: string;
  detail: string;
  accent: 'blue' | 'purple' | 'green' | 'amber';
  icon: React.ReactNode;
};

function MetricCard({ title, value, detail, accent, icon }: MetricCardProps) {
  return (
    <div className={`metric-card accent-${accent}`}>
      <div className="metric-header">
        <div className="metric-icon">{icon}</div>
        <span className="metric-title">{title}</span>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return <div className="empty-state">{message}</div>;
}

function VariableSelector({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

export default App;
