import { Injectable, inject } from '@angular/core';
import * as semver from 'semver';
import { ApiService } from './api.service';
import { AppPathsService } from './app-paths.service';
import { APP_CONFIG } from '../../environments/environment';

export interface TmplFileInfo {
  fileName: string;
  filePath: string;
  type: string;
  content?: string;
  folderName: string;
  relativeFilePath: string;
}

/** One parameter as the report's parameters DSL declares it: its keys, flat. */
export interface ReportParameter {
  id: string;
  /** `string`, `integer`, `decimal`, `boolean`, `date` or `datetime`. */
  type: string;
  value?: any;
  label?: string;
  description?: string;
  defaultValue?: any;
  required?: boolean;
  /** A value, or `{ name }`: another parameter, whose value is the bound. */
  min?: number | string | { name: string };
  max?: number | string | { name: string };
  maxLength?: number;
  pattern?: string;
  /** `text`, `date`, `datetime`, `select`, `multiselect`, `radio`, `checkbox` or `dateRange`; none: the type picks. */
  control?: string;
  format?: string;
  /** One SQL text, or the list of `{ value, label }`; the server answers the SQL as rows. */
  choices?: string | { value: unknown; label: string }[];
  searchable?: boolean;
  /** The other parameters the choices' SQL names: written by the server. */
  choicesDependOn?: string[];
}

export interface CfgTmplFileInfo {
  fileName: string;
  filePath: string;
  templateName: string;
  capReportGenerationMailMerge: boolean;
  capReportDistribution: boolean;
  dsInputType: string;
  notes: string;
  type: string;
  folderName: string;
  relativeFilePath: string;
  isFallback: boolean;
  scriptOptionsSelectFileExplorer: string;
  activeClicked?: boolean;
  useEmlConn?: boolean;
  emlConnCode?: string;

  // For JasperReports: DB connection code (from datasource.properties or default)
  dbConnectionCode?: string;

  reportParameters: ReportParameter[];

  // The parameters spec's own type: 'loop-multiple-rows' asks for CSV rows, one per document
  reportParametersType?: string;

  // Parsed Tabulator DSL options -- flat map matching tabulator.info constructor options
  tabulatorOptions?: {
    height?: string | number;
    clicksFilter?: boolean;
    options?: Record<string, any>; // the table's tabulator.info settings (layout, pagination, etc.)
    columns?: Array<{ field?: string; label?: string; [k: string]: unknown }>;
  };

  // Parsed Chart DSL options (type, labelField, seriesField, options, datasets)
  chartOptions?: {
    type?: string;
    labelField?: string;
    seriesField?: string;
    options?: any;
    datasets?: Array<{ field?: string; label?: string; color?: string; type?: string; [k: string]: any }>;
  };

  // Parsed Pivot Table DSL options
  pivotTableOptions?: {
    rows?: string[];
    cols?: string[];
    values?: string[];
    aggregation?: string;
    type?: string;
    rowOrder?: string;
    colOrder?: string;
    rowTotals?: boolean;
    colTotals?: boolean;
    exclude?: Record<string, string[]>;
    table?: string;
    options?: Record<string, unknown>; // the pivot library's own tuning
  };
}

@Injectable({
  providedIn: 'root',
})
export class ReportsService {

  configurationFiles: Array<CfgTmplFileInfo> = [];
  templateFiles: Array<TmplFileInfo> = [];

  CONFIGURATION_FOLDER_PATH: string;
  CONFIGURATION_REPORTS_FOLDER_PATH: string;
  CONFIGURATION_DEFAULTS_FOLDER_PATH: string;
  CONFIGURATION_SAMPLES_FOLDER_PATH: string;
  CONFIGURATION_BURST_FOLDER_PATH: string;
  CONFIGURATION_TEMPLATES_FOLDER_PATH: string;
  INTERNAL_SETTINGS_FILE_PATH: string;

  currentConfigurationTemplatePath: string;
  currentConfigurationTemplateName: string;
  currentConfigurationTemplate: CfgTmplFileInfo;

  product: string = 'DataPallas';
  version: any;
  isWindows: boolean = false;
  isServerVersion: boolean = false;
  numberOfUserVariables: number;

  // Cache for loaded DSL details to avoid re-parsing
  private configDetailsCache: Map<string, {
    reportParameters?: ReportParameter[];
    reportParametersType?: string;
    tabulatorOptions?: any;
    chartOptions?: any;
    pivotTableOptions?: any;
  }> = new Map();

  public apiService = inject(ApiService);
  private appPathsService = inject(AppPathsService);

  /**
   * A report's saves, in the order they were asked for. An editor saves at every change, and the server checks a
   * script before writing it, so one save could overtake a later one and the older text was the one left in the file
   * (e2e 2026-12-09: the parameters spec's first save took 4.5 s and landed after the five that followed it; the
   * report then had no parameters). Each save of a report waits for the one asked for before it.
   */
  private readonly reportSaves = new Map<string, Promise<unknown>>();

  private inReportOrder<T>(reportId: string, save: () => Promise<T>): Promise<T> {
    const previous = this.reportSaves.get(reportId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(save);
    this.reportSaves.set(reportId, next);
    const forget = () => {
      if (this.reportSaves.get(reportId) === next) this.reportSaves.delete(reportId);
    };
    next.then(forget, forget);
    return next;
  }

  constructor() {
    this.CONFIGURATION_FOLDER_PATH = `${APP_CONFIG.folders.config}`;
    this.INTERNAL_SETTINGS_FILE_PATH = `${this.CONFIGURATION_FOLDER_PATH}/_internal/settings.xml`;
    this.CONFIGURATION_DEFAULTS_FOLDER_PATH = `${this.CONFIGURATION_FOLDER_PATH}/_defaults`;
    this.CONFIGURATION_BURST_FOLDER_PATH = `${APP_CONFIG.folders.config}/burst`;
    this.CONFIGURATION_REPORTS_FOLDER_PATH = `${APP_CONFIG.folders.config}/reports`;
    this.CONFIGURATION_SAMPLES_FOLDER_PATH = `${APP_CONFIG.folders.config}/samples`;
    this.CONFIGURATION_TEMPLATES_FOLDER_PATH = `templates`;
  }

  getDefaultsConfigurationValuesFilePath(): string {
    return `${this.CONFIGURATION_DEFAULTS_FOLDER_PATH}/settings.xml`;
  }

  getMyReportsConfigurationValuesFilePath(): string {
    return `${this.CONFIGURATION_BURST_FOLDER_PATH}/settings.xml`;
  }

  async loadImageAsDataUrl(imagePath: string): Promise<string> {
    // Important: Explicitly set Accept header to image/*
    const response = await fetch(
      `/api/reports/serve-asset?path=${encodeURIComponent(imagePath)}`,
      {
        headers: {
          Accept: 'image/*', // This is critical
        },
      },
    );

    if (!response.ok) {
      console.error(
        `Failed to load image: ${imagePath}, status: ${response.status}`,
      );
      return null;
    }

    const blob = await response.blob();

    // Convert blob to data URL
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
  }

  // ===== NEW ID-based methods =====

  async loadDefaults(): Promise<any> {
    const systemInfo = await this.apiService.get('/system/info');

    if (!systemInfo) {
      return;
    }

    this.isWindows = systemInfo.osName.startsWith('Windows');

    this.product = systemInfo.product;

    if (this.product.toLowerCase().includes('server')) {
      this.isServerVersion = true;
    }

    let xmlSettings = {
      documentburster: {
        settings: null,
      },
    };

    xmlSettings.documentburster = await this.apiService.get('/reports/_defaults/settings');

    this.version = xmlSettings.documentburster.settings.version;

    // What the licence chip, the About tab and the update screen show (through ConfigurationRepository):
    // the installed product and version, the same two this service reads them from.
    this.appPathsService.product = this.product;
    this.appPathsService.version = semver.coerce(String(this.version));

    return xmlSettings;
  }

  async loadReportSettings(reportId: string): Promise<{
    documentburster: {
      settings: any;
    };
  }> {
    let xmlSettings = {
      documentburster: { settings: {} },
    };

    xmlSettings.documentburster = await this.apiService.get(
      `/reports/${encodeURIComponent(reportId)}/settings`,
    );

    return xmlSettings;
  }

  async loadSettingsByPath(configFilePath: string): Promise<{
    documentburster: {
      settings: any;
    };
  }> {
    let xmlSettings = {
      documentburster: { settings: {} },
    };

    // Use the by-path backend endpoint — distinct from /reports/{id}/settings,
    // which always resolves to {id}/settings.xml. The configuration-load
    // workflow needs to read arbitrary files (e.g. migrated configs named
    // burst/15-settings-6.2-custom.xml) by their full path, not by reportId.
    const result = await this.apiService.get(`/reports/load-by-path`, {
      path: configFilePath,
    });
    // console.log('[RB-DIAG] loadSettingsByPath path:', configFilePath, 'result keys:', result ? Object.keys(result) : result);
    xmlSettings.documentburster = result;

    return xmlSettings;
  }

  async saveReportSettings(
    reportId: string,
    xmlSettings: {
      documentburster: any;
    },
  ) {
    xmlSettings.documentburster.settings?.attachments?.items?.attachmentItems?.forEach(
      (item: { selected?: boolean }) => {
        delete item.selected;
      },
    );

    return this.inReportOrder(reportId, () =>
      this.apiService.put(`/reports/${encodeURIComponent(reportId)}/settings`, xmlSettings.documentburster),
    );
  }

  async loadReportDataSource(reportId: string): Promise<any> {
    return this.apiService.get(
      `/reports/${encodeURIComponent(reportId)}/datasource`,
    );
  }

  async saveReportDataSource(
    reportId: string,
    xmlReporting: { documentburster: {} },
  ) {
    return this.inReportOrder(reportId, () =>
      this.apiService.put(`/reports/${encodeURIComponent(reportId)}/datasource`, xmlReporting.documentburster),
    );
  }

  /**
   * Load template content for a specific output type.
   * Backend computes the path: templates/reports/{reportId}/{reportId}-{type}.{ext}
   * Each output type has its own template file.
   */
  async loadReportTemplateByType(reportId: string, outputType: string): Promise<string> {
    const textHeaders = new Headers({ Accept: 'text/plain' });
    return this.apiService.get(
      `/reports/${encodeURIComponent(reportId)}/template/${encodeURIComponent(outputType)}`,
      undefined,
      textHeaders,
      'text',
    );
  }

  /**
   * Save template content for a specific output type.
   */
  async saveReportTemplateByType(reportId: string, outputType: string, content: string, assetSourceDir?: string): Promise<{ documentpath?: string }> {
    const textHeaders = new Headers({ 'Content-Type': 'text/plain' });
    const assetParam = assetSourceDir ? `?assetSourceDir=${encodeURIComponent(assetSourceDir)}` : '';
    return this.inReportOrder(reportId, () =>
      this.apiService.put(
        `/reports/${encodeURIComponent(reportId)}/template/${encodeURIComponent(outputType)}${assetParam}`,
        content,
        textHeaders,
      ),
    );
  }

  /**
   * Load template content for a report.
   * Backend resolves the template path from the report's config — no type needed.
   */
  async loadReportTemplate(reportId: string): Promise<string> {
    const result = await this.apiService.get(
      `/reports/${encodeURIComponent(reportId)}/template`,
      undefined,
      new Headers({
        Accept: 'text/plain',
        'Content-Type': 'application/json',
      }),
      'text',
    );

    return result || '';
  }

  /**
   * Save template content for a report.
   * Backend resolves the template path from the report's config.
   */
  /**
   * Load a Groovy DSL script (tabulator, chart, pivot, datasource, etc.) by reportId and type.
   */
  async loadReportScript(reportId: string, scriptType: string): Promise<string> {
    const textHeaders = new Headers({ Accept: 'text/plain' });
    return this.apiService.get(
      `/reports/${encodeURIComponent(reportId)}/script/${encodeURIComponent(scriptType)}`,
      undefined,
      textHeaders,
      'text',
    );
  }

  /**
   * Save a Groovy DSL script by reportId and type.
   */
  async saveReportScript(reportId: string, scriptType: string, content: string) {
    const textHeaders = new Headers({ 'Content-Type': 'text/plain' });
    return this.inReportOrder(reportId, () =>
      this.apiService.put(
        `/reports/${encodeURIComponent(reportId)}/script/${encodeURIComponent(scriptType)}`,
        content,
        textHeaders,
      ),
    );
  }

  async saveReportTemplate(reportId: string, content: string) {
    const textHeaders = new Headers({ 'Content-Type': 'text/plain' });
    return this.inReportOrder(reportId, () =>
      this.apiService.put(`/reports/${encodeURIComponent(reportId)}/template`, content, textHeaders),
    );
  }

  /**
   * MINIMAL LOADING - Fast startup.
   * Returns only basic metadata needed for UI menus (no DSL parsing).
   * DSL options are loaded on-demand via loadReportDetails().
   */
  async loadAllReports({
    forceReload = false,
    fullLoad = false,  // Set to true for backward-compat scenarios needing all details upfront
  }: { forceReload?: boolean; fullLoad?: boolean } = {}): Promise<Array<CfgTmplFileInfo>> {
    if (
      !forceReload &&
      this.configurationFiles &&
      this.configurationFiles.length > 0
    )
      return this.configurationFiles;

    // Clear cache on force reload
    if (forceReload) {
      this.configDetailsCache.clear();
    }

    // Use minimal endpoint for fast startup, full endpoint only when explicitly needed
    const endpoint = fullLoad ? '/reports?withDetails=true' : '/reports';
    this.configurationFiles = await this.apiService.get(endpoint);

    return this.configurationFiles;
  }

  /**
   * FULL DETAILS LOADING - On-demand for a specific configuration.
   * Loads and caches DSL options (reportParameters, tabulatorOptions, etc.)
   * Merges the loaded details into the existing configurationFiles entry.
   *
   * @param configFile The configuration to load details for
   * @returns The updated configuration with DSL options populated
   */
  async loadReportDetails(configFile: CfgTmplFileInfo): Promise<CfgTmplFileInfo> {
    // Only reports, samples, and jasper reports have details to load
    if (configFile.type !== 'config-reports' && configFile.type !== 'config-samples'
      && configFile.type !== 'config-jasper-reports' && configFile.type !== 'config-jasper-legacy-reports') {
      return configFile;
    }

    const cacheKey = configFile.filePath;

    // Check cache first
    if (this.configDetailsCache.has(cacheKey)) {
      const cached = this.configDetailsCache.get(cacheKey);
      configFile.reportParameters = cached.reportParameters || [];
      configFile.reportParametersType = cached.reportParametersType;
      configFile.tabulatorOptions = cached.tabulatorOptions;
      configFile.chartOptions = cached.chartOptions;
      configFile.pivotTableOptions = cached.pivotTableOptions;
      return configFile;
    }

    try {
      const details = await this.apiService.get(`/reports/${encodeURIComponent(configFile.folderName)}`);

      if (details) {
        // Merge loaded details into the config
        configFile.reportParameters = details.reportParameters || [];
        configFile.reportParametersType = details.reportParametersType;
        configFile.tabulatorOptions = details.tabulatorOptions;
        configFile.chartOptions = details.chartOptions;
        configFile.pivotTableOptions = details.pivotTableOptions;

        // Cache the results
        this.configDetailsCache.set(cacheKey, {
          reportParameters: configFile.reportParameters,
          reportParametersType: configFile.reportParametersType,
          tabulatorOptions: configFile.tabulatorOptions,
          chartOptions: configFile.chartOptions,
          pivotTableOptions: configFile.pivotTableOptions,
        });
      }
    } catch (error) {
      console.error(`Failed to load config details for ${configFile.folderName}:`, error);
    }

    return configFile;
  }

  /**
   * The rows of a report whose parameters loop multiple rows, for the given rows of values (one object of
   * parameter values per document): what Generate would make documents of, nothing generated (View Data).
   */
  async fetchReportDataForRows(
    reportId: string,
    paramRows: Record<string, string>[],
  ): Promise<{ data: any[]; reportColumnNames: string[]; executionTimeMs: number; totalRows: number }> {
    return this.apiService.post(`/reports/${encodeURIComponent(reportId)}/data`, { paramRows });
  }

  /**
   * Invalidate cached details for a specific configuration.
   * Call this when DSL files are saved/modified to ensure fresh data on next load.
   */
  invalidateConfigDetailsCache(filePath?: string): void {
    if (filePath) {
      this.configDetailsCache.delete(filePath);
    } else {
      // Clear entire cache
      this.configDetailsCache.clear();
    }
  }

  async loadAllReportTemplates() {
    this.templateFiles = await this.apiService.get('/reports?type=templates');
    return this.templateFiles;
  }

  getConfigurations() {
    if (this.configurationFiles && this.configurationFiles.length > 0) {
      return this.configurationFiles.filter(
        (configuration) => configuration.type != 'config-samples',
      );
    }
  }

  getMailMergeConfigurations(filter?: { samples?: boolean }) {
    if (this.configurationFiles && this.configurationFiles.length > 0) {
      return this.configurationFiles.filter((configuration) => {
        let filterCondition = configuration.capReportGenerationMailMerge;

        if (filterCondition)
          filterCondition =
            filterCondition && configuration.dsInputType !== 'ds.dashboard';

        if (filter && !filter.samples)
          filterCondition =
            filterCondition && !configuration.filePath.includes('samples');

        return filterCondition;
      });
    }
  }

  getSampleConfigurations() {
    if (this.configurationFiles && this.configurationFiles.length > 0) {
      return this.configurationFiles.filter(
        (configuration) => configuration.type == 'config-samples',
      );
    }
  }

  /** JasperReports 7 templates, from config/reports-jasper/. */
  getJasperReportConfigurations() {
    if (this.configurationFiles && this.configurationFiles.length > 0) {
      return this.configurationFiles.filter(
        (configuration) => configuration.type === 'config-jasper-reports',
      );
    }
    return [];
  }

  /** Classic JRXML templates (JasperReports 1.x - 6.21), from config/reports-jasper-legacy/. */
  getJasperLegacyReportConfigurations() {
    if (this.configurationFiles && this.configurationFiles.length > 0) {
      return this.configurationFiles.filter(
        (configuration) => configuration.type === 'config-jasper-legacy-reports',
      );
    }
    return [];
  }

  getReportTemplates(outputType: string, options: any = {}) {
    // Filter templates by output type
    const templatesOfType = this.templateFiles.filter((tplFile) => {
      if (outputType === 'output.docx' && tplFile.fileName.endsWith('.docx'))
        return true;
      if (
        (outputType === 'output.html' ||
          outputType === 'output.dashboard' ||
          outputType === 'output.pdf' ||
          outputType === 'output.xlsx') &&
        tplFile.fileName.endsWith('.html')
      )
        return true;

      if (
        outputType === 'output.fop2pdf' &&
        (tplFile.fileName.endsWith('.fo') || tplFile.fileName.endsWith('.xsl') || tplFile.fileName.endsWith('.xslt'))
      )
        return true;

      return false;
    });

    // Further filter by configuration folder for DOCX templates only
    let filteredTemplates = templatesOfType;
    if (
      outputType === 'output.docx' &&
      this.currentConfigurationTemplate?.folderName
    ) {
      const folderToMatch = `/reports/${this.currentConfigurationTemplate.folderName}/`;
      filteredTemplates = templatesOfType.filter((tplFile) => {
        // Only include templates that are in the specific subfolder matching the current configuration
        return tplFile.filePath.includes(folderToMatch);
      });
    }

    // Apply sample filter if needed
    if (options && options.hasOwnProperty('samples')) {
      return filteredTemplates.filter((tplFile) => {
        if (options.samples) return tplFile.type.includes('-sample');
        return !tplFile.type.includes('-sample');
      });
    }

    return filteredTemplates;
  }

  // --- NEW atomic methods for report CRUD operations ---

  async createReport(
    reportId: string,
    templateName: string,
    capReportDistribution: boolean,
    capReportGenerationMailMerge: boolean,
    copyFromReportId?: string,
  ): Promise<CfgTmplFileInfo> {
    return this.apiService.post('/reports', {
      reportId,
      templateName,
      capReportDistribution,
      capReportGenerationMailMerge,
      copyFromReportId,
    });
  }

  async duplicateReport(
    sourceReportId: string,
    targetReportId: string,
    templateName: string,
    capReportDistribution: boolean,
    capReportGenerationMailMerge: boolean,
  ): Promise<CfgTmplFileInfo> {
    return this.apiService.post(
      `/reports/${sourceReportId}/duplicate`,
      {
        targetReportId,
        templateName,
        capReportDistribution,
        capReportGenerationMailMerge,
      },
    );
  }

  async deleteReport(reportId: string): Promise<void> {
    return this.apiService.delete(`/reports/${reportId}`);
  }

  async restoreDefaults(reportId: string): Promise<void> {
    return this.apiService.post(
      `/reports/${reportId}/restore-defaults`,
    );
  }

  requiresInputFile(report: CfgTmplFileInfo): boolean {
    if (!report) return true;
    if (report.dsInputType === 'ds.jasper' || report.dsInputType === 'ds.jasperlegacy') return false;
    if (report.dsInputType === 'ds.sqlquery') return false;
    if (report.dsInputType === 'ds.scriptfile') {
      const sel = (report.scriptOptionsSelectFileExplorer ?? 'notused');
      return sel !== 'notused';
    }
    return true;
  }

  requiresParameters(report: CfgTmplFileInfo): boolean {
    if (!report) return true;
    return !!(report.reportParameters && report.reportParameters.length > 0);
  }

  allowedInputFileTypes(report: CfgTmplFileInfo): string {
    if (!report) return 'notused';
    const dsInputType = report.dsInputType;
    const scriptOptionsSelectFileExplorer = report.scriptOptionsSelectFileExplorer;
    if (!dsInputType) return 'notused';
    if (['ds.csvfile', 'ds.tsvfile', 'ds.fixedwidthfile'].includes(dsInputType))
      return '.csv, .tsv, .tab, .txt, .prn, .dat';
    if (dsInputType === 'ds.xmlfile') return '.xml';
    if (dsInputType === 'ds.excelfile') return '.xlsx, .xls';
    if (dsInputType === 'ds.script') return scriptOptionsSelectFileExplorer;
    return 'notused';
  }

  convertParamValue(type: string, value: any): any {
    switch (type) {
      case 'date':
      case 'datetime':
        return value;
      case 'integer':
        return parseInt(value, 10);
      case 'boolean':
        return Boolean(value);
      default:
        return value;
    }
  }

  // V4: base URL for web components (rb-tabulator, rb-chart, rb-pivot-table).
  // Component appends /reports/{id}/data to this — so /api is the right base now.
  get apiBaseUrl(): string {
    return this.apiService.BACKEND_URL;
  }

  async getReportData(
    reportId: string,
    parameters: { [key: string]: any },
    testMode: boolean = false,
  ) {
    const params = new URLSearchParams();
    if (testMode) {
      params.set('testMode', 'true');
    }

    Object.entries(parameters).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        params.set(key, value.toString());
      }
    });

    const paramsObj = {};
    params.forEach((value, key) => {
      paramsObj[key] = value;
    });

    const result = await this.apiService.get(
      `/reports/${reportId}/data`,
      paramsObj,
    );
    return result;
  }

}
