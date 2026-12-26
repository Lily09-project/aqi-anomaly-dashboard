export interface QuantileHour {
  h: number;
  t: string;
  p10: number;
  p50: number;
  p90: number;
}

export interface Station {
  last_observed?: string | null;
  forecast_input_filled?: boolean;
  station: string;
  county: string;
  latitude: number | null;
  longitude: number | null;
  coordinate_source: string;
  aqi: number | null;
  pm25: number;
  pm10: number;
  o3: number;
  wind_speed: number;
  category: string;
  category_label: string;
  history: { t: string; aqi: number | null }[];
  forecast: QuantileHour[];
}

export interface Category {
  upper: number;
  key: string;
  label: string;
}

export interface Overview {
  latest: string;
  stations: Station[];
  categories: Category[];
  planner_thresholds: { sensitive: number; general: number };
}

export interface Link {
  upstream: string;
  downstream: string;
  lag_hours: number;
  r: number;
  r_synchronous: number | null;
  truth_lag: number | null;
  wind_alignment?: number | null;
  wind_pairs?: number;
}

export interface Propagation {
  max_lag: number;
  min_correlation: number;
  links: Link[];
  nearest_upstream: Record<string, { upstream: string; lag_hours: number }>;
  matrix: Record<string, Record<string, { lag: number; r: number }>>;
  episode: { start: string | null; end: string | null; times: string[]; aqi: Record<string, (number | null)[]> };
  ground_truth: Record<string, number> | null;
}

export interface Driver {
  variable: string;
  label: string;
  z: number;
}

export interface AnomalyEvent {
  id: string;
  station: string;
  start: string;
  end: string;
  peak: string;
  duration_hours: number;
  peak_aqi: number;
  peak_pm25: number;
  kind: "local" | "regional";
  drivers: Driver[];
  similar: { event_id: string; distance: number }[];
  context: { t: string; pm25: number | null; baseline: number | null }[];
}

export interface Anomalies {
  threshold: number;
  regional_window_hours: number;
  variables: Record<string, string>;
  events: AnomalyEvent[];
  validation: {
    injected_events: number;
    recall: number;
    local_events: number;
    local_precision: number | null;
    injected_labelled_regional: number;
  } | null;
}

export interface WhatIfInput {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  default: number;
}

export interface WhatIf {
  inputs: WhatIfInput[];
  feature_order: string[];
  means: number[];
  scales: number[];
  coefficients: number[];
  intercept: number;
  residual_p10: number;
  residual_p90: number;
  calibration_size: number;
  parity_cases: { inputs: Record<string, number>; expected: number }[];
}

export interface HorizonMetrics {
  h: number;
  rmse: number;
  /** Test hours whose actual AQI was above the threshold. */
  high_aqi: { threshold: number; count: number; mae: number | null; persistence_mae: number | null };
  coverage: number;
  mae: number;
  mae_without_upstream: number;
  persistence_mae: number;
  climatology_mae: number;
  downstream_mae: number | null;
  downstream_mae_without_upstream: number | null;
  /** Offsets of P10/P50/P90 from the point forecast: [−half width, 0, +half width]. */
  interval: [number, number, number];
  /** Split-conformal half width: P90 − P50 = P50 − P10 before clipping at zero. */
  interval_half_width: number;
  /** Median calibration residual. A diagnostic: it is not added to the forecast. */
  calibration_median_residual: number;
  /** Test MAE had that median been added to the forecast. */
  mae_with_calibration_shift: number;
  calibration_size: number;
  test_size: number;
  station_coverage?: Record<string, number>;
  station_test_size?: Record<string, number>;
  station_mae?: Record<string, number>;
}

export interface Model {
  split: { train_end: string; calibration_end: string; test_end: string };
  features: string[];
  target_coverage: number;
  interval_method: string;
  horizons: HorizonMetrics[];
  downstream_stations: string[];
  drift: { station: string; reference_mean: number | null; current_mean: number | null; shift_sd: number | null; status: string }[];
}

export interface Provenance {
  data_source: string;
  is_simulated: boolean;
  is_model_estimate?: boolean;
  aqi_standard?: string;
  model_name?: string | null;
  native_temporal_resolution_hours?: number | null;
  api_output_temporal_resolution_hours?: number | null;
  spatial_resolution_km?: number | null;
  timezone?: string;
  ozone_unit?: string;
  interpolation?: string | null;
  provider: string | null;
  seed: number;
  range: { start: string; end: string };
  stations: number;
  rows: number;
  completeness: number | null;
  input_sha256: string | null;
  schema_sha256: string | null;
  injected_events_file: string | null;
  sources: { label: string; url: string }[];
}

export type MapLayer = "aqi" | "pm25" | "pm10" | "o3";

export interface MapCell {
  /** Centre of the CAMS cell. */
  latitude: number;
  longitude: number;
  counties: string[];
  /** County whose seat is closest to the centre. */
  near: string;
  layers: Record<MapLayer, (number | null)[]>;
}

export interface AirMap {
  status: "ok" | "sample" | "unavailable";
  cell_degrees: number;
  now: string | null;
  times: string[];
  units: Record<MapLayer, string>;
  cells: MapCell[];
}

/** Every published forecast and the values the same source later gave (src/forecast_archive.py). */
export interface ForecastHistory {
  schema_version: number;
  horizon_hours: number;
  snapshots: { origin: string; saved_at: string; stations: Record<string, { p10: number[]; p50: number[]; p90: number[] }> }[];
  /** Location → Taiwan-local hour → AQI. */
  later_values: Record<string, Record<string, number>>;
}

export interface Manifest {
  schema_version: string;
  files: Record<string, string>;
}

export interface DataFiles {
  "map.json": AirMap;
  "overview.json": Overview;
  "propagation.json": Propagation;
  "anomalies.json": Anomalies;
  "whatif.json": WhatIf;
  "model.json": Model;
  "provenance.json": Provenance;
  /** Only production deployments publish this one; check the manifest before loading it. */
  "forecast-history.json": ForecastHistory;
}
