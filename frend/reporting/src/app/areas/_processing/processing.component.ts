import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  DestroyRef,
  ViewChild,
  TemplateRef,
  ElementRef,
  inject,
  CUSTOM_ELEMENTS_SCHEMA,
} from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
import { SHARED_IMPORTS } from '../../shared/shared-imports';
import { LogFilesViewerSeparateTabsComponent } from '../../components/log-files-viewer-separate-tabs/log-files-viewer-separate-tabs.component';
import { LicenseComponent } from '../../components/license/license.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { interval, Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

import * as _ from 'lodash';

import { ExecutionStatsService } from '../../providers/execution-stats.service';

import { leftMenuTemplate } from './templates/_left-menu';
import { tabsTemplate } from './templates/_tabs';

import { tabBurstTemplate } from './templates/tab-burst';
import { tabGenerateReportsTemplate } from './templates/tab-generate-reports';
import { tabExploreDataTemplate } from './templates/tab-explore-data';
import { tabCustomerPortalTemplate } from './templates/tab-customer-portal';

import { tabMergeBurstTemplate } from './templates/tab-merge-burst';
import { tabQualityAssuranceTemplate } from './templates/tab-quality-assurance';
import { tabLogsTemplate } from './templates/tab-logs';
import { tabSamplesTemplate } from './templates/tab-samples';
import { modalSamplesLearnMoreTemplate } from './templates/modal-samples-learn-more';
import { modalSampleMakeACopyTemplate } from './templates/modal-sample-make-a-copy';

import { tabLicenseTemplate } from './templates/tab-license';

import { resumeJobsTemplate } from './templates/resume-jobs';

import Utilities from '../../helpers/utilities';
import { PAGE_WINDOW_MAX, buildPageWindow } from '../../helpers/pagination';
import { ConfirmService } from '../../components/dialog-confirm/confirm.service';
import { InfoService } from '../../components/dialog-info/info.service';
import { SampleInfo, SamplesService } from '../../providers/samples.service';
import {
  CfgTmplFileInfo,
  ReportParameter,
  ConfigurationRepository,
} from '../../providers/configuration-repository.service';
import { ApiService } from '../../providers/api.service';
import { JobsService } from '../../providers/jobs.service';
import { SystemService } from '../../providers/system.service';
import { ProcessingService } from '../../providers/processing.service';
import { StateStoreService } from '../../providers/state-store.service';
import { ReportsService } from '../../providers/reports.service';
import { AuthService } from '../../providers/auth.service';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  DslService,
  ReportDataResult,
} from '../../providers/dsl.service';
import { AppsManagerService, ManagedApp } from '../../components/apps-manager/apps-manager.service';
import { DashboardService } from '../../providers/dashboard.service';
import { ToastrMessagesService } from '../../providers/toastr-messages.service';
import { AiManagerComponent, AiManagerLaunchConfig } from '../../components/ai-manager/ai-manager.component';

@Component({
    selector: 'dburst-processing',
    template: `
    <aside class="app-sidebar fixed overflow-y-auto z-[810]"
           style="top:calc(64px + var(--cet-offset)); left:0; bottom:30px; width:var(--sidebar-w); overflow-x:hidden; transition:width 0.2s ease; background-color:var(--app-sidebar-bg); border-right:1px solid var(--app-sidebar-border);">
      ${leftMenuTemplate}
    </aside>
    <div class="relative" style="margin-left:var(--sidebar-w); transition:margin-left 0.2s ease; padding-left:1rem; padding-right:1rem; min-height: calc(100vh - var(--app-header-h) - var(--app-statusbar-h) - var(--cet-offset) - var(--app-main-pt));">
      <section class="content"><div>${tabsTemplate}</div></section>
    </div>
    ${tabBurstTemplate} ${tabGenerateReportsTemplate}
    ${tabExploreDataTemplate} ${tabCustomerPortalTemplate} ${tabMergeBurstTemplate}
    ${tabQualityAssuranceTemplate} ${tabLogsTemplate} ${tabSamplesTemplate}
    ${modalSamplesLearnMoreTemplate} ${modalSampleMakeACopyTemplate} ${tabLicenseTemplate} ${resumeJobsTemplate}
  `,
    standalone: true,
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    imports: [...SHARED_IMPORTS, NgSelectModule, LogFilesViewerSeparateTabsComponent, LicenseComponent],
})
export class ProcessingComponent implements OnInit, OnDestroy {
  isModalSamplesLearnMoreVisible = false;

  modalSampleInfo = {
    id: '',
    title: '',
    capReportSplitting: false,
    capReportDistribution: false,
    capReportGenerationMailMerge: false,
    inputDetails: '' as string | SafeHtml,
    outputDetails: '' as string | SafeHtml,
    notes: '',
    configurationFilePath: '',
    configurationFileName: '',
    documentation: '',
  };

  private destroyRef = inject(DestroyRef);

  @ViewChild('tabBurstTemplate', { static: true })
  tabBurstTemplate: TemplateRef<any>;

  @ViewChild('tabGenerateReportsTemplate', { static: true })
  tabGenerateReportsTemplate: TemplateRef<any>;

  @ViewChild('tabExploreDataTemplate', { static: true })
  tabExploreDataTemplate: TemplateRef<any>;

  @ViewChild('tabCustomerPortalTemplate', { static: true })
  tabCustomerPortalTemplate: TemplateRef<any>;

  @ViewChild('tabMergeBurstTemplate', { static: true })
  tabMergeBurstTemplate: TemplateRef<any>;

  @ViewChild('tabQualityAssuranceTemplate', { static: true })
  tabQualityAssuranceTemplate: TemplateRef<any>;
  @ViewChild('tabLogsTemplate', { static: true })
  tabLogsTemplate: TemplateRef<any>;

  @ViewChild('tabSamplesTemplate', { static: true })
  tabSamplesTemplate: TemplateRef<any>;

  @ViewChild('tabLicenseTemplate', { static: true })
  tabLicenseTemplate: TemplateRef<any>;
  @ViewChild('resumeJobsTemplate', { static: true })
  resumeJobsTemplate: TemplateRef<any>;

  @ViewChild('burstFileUploadInput') burstFileUploadInput: ElementRef;
  @ViewChild('reportingFileUploadInput') reportingFileUploadInput: ElementRef;

  @ViewChild('qaFileUploadInput') qaFileUploadInput: ElementRef;
  @ViewChild('mergeFilesUploadInput') mergeFilesUploadInput: ElementRef;

  numberOfGenerateReportsConfigured: number = 0;

  visibleTabs: {
    id: string;
    heading: string;
    ngTemplateOutlet: string;
    active: boolean;
  }[];

  ALL_TABS = [
    {
      id: 'burstTab',
      heading: 'AREAS.PROCESSING.TABS.BURST',
      ngTemplateOutlet: 'tabBurstTemplate',
    },
    {
      id: 'reportGenerationMailMergeTab',
      heading: 'AREAS.PROCESSING.TABS.MAILMERGE-CLASSICREPORTS',
      ngTemplateOutlet: 'tabGenerateReportsTemplate',
    },
    {
      id: 'cmsWebPortalTab',
      heading: 'AREAS.PROCESSING.TABS.CMS-WEBPORTAL',
      ngTemplateOutlet: 'tabExploreDataTemplate',
    },
    {
      id: 'customerPortalTab',
      heading: 'AREAS.PROCESSING.TABS.CUSTOMER-PORTAL',
      ngTemplateOutlet: 'tabCustomerPortalTemplate',
    },
    {
      id: 'mergeBurstTab',
      heading: 'AREAS.PROCESSING.TABS.MERGE-BURST',
      ngTemplateOutlet: 'tabMergeBurstTemplate',
    },
    {
      id: 'procQualityTab',
      heading: 'AREAS.PROCESSING.TABS.QUALITY-ASSURANCE',
      ngTemplateOutlet: 'tabQualityAssuranceTemplate',
    },
    {
      id: 'procSamplesTab',
      heading: 'AREAS.PROCESSING.TABS.SAMPLES',
      ngTemplateOutlet: 'tabSamplesTemplate',
    },
    {
      id: 'logsTab',
      heading: 'AREAS.PROCESSING.TABS.LOGGING-TRACING',
      ngTemplateOutlet: 'tabLogsTemplate',
    },
    {
      id: 'licenseTab',
      heading: 'SHARED-TABS.LICENSE',
      ngTemplateOutlet: 'tabLicenseTemplate',
    },
  ];

  MENU_SELECTED_X_VISIBLE_TABS = [
    {
      selectedMenu: 'burstMenuSelected',
      visibleTabs: [
        'burstTab',
        'reportGenerationMailMergeTab',
        'cmsWebPortalTab',
        'customerPortalTab',
        'logsTab',
        'licenseTab',
      ],
    },
    {
      selectedMenu: 'mergeBurstMenuSelected',
      visibleTabs: ['mergeBurstTab', 'logsTab', 'licenseTab'],
    },
    {
      selectedMenu: 'qualityMenuSelected',
      visibleTabs: ['procQualityTab', 'logsTab', 'licenseTab'],
    },
    {
      selectedMenu: 'logsMenuSelected',
      visibleTabs: ['logsTab', 'licenseTab'],
    },
    {
      selectedMenu: 'samplesMenuSelected',
      visibleTabs: ['procSamplesTab', 'logsTab', 'licenseTab'],
    },
  ];

  protected xmlSettings = {
    documentburster: {
      settings: null,
    },
  };
  currentLeftMenu: string;
  // Index of the active <dp-tab> in `visibleTabs`. Bound to <dp-tabs [activeIndex]>.
  activeTabIdx = 0;

  protected reportgenerationmailmerge = [
    { id: 'payslips.xml', name: 'Payslips' },
    { id: 'invoices.xml', name: 'Invoices' },
    { id: 'bills.xml', name: 'Bills' },
  ];

  cmsPortalApp: ManagedApp[] = [];
  dashboardReports: CfgTmplFileInfo[] = [];
  dashboardFilteredReports: CfgTmplFileInfo[] = [];
  dashboardPage = 0;
  readonly dashboardPageSize = 3;
  dashboardSearchTerm = '';
  isDashboardRefreshing = false;
  private dashboardSearchSubject = new Subject<string>();

  get dashboardTotalPages(): number {
    return Math.max(1, Math.ceil(this.dashboardFilteredReports.length / this.dashboardPageSize));
  }
  get dashboardPageStart(): number {
    return this.dashboardPage * this.dashboardPageSize;
  }
  get dashboardPageEnd(): number {
    return Math.min(this.dashboardFilteredReports.length, this.dashboardPageStart + this.dashboardPageSize);
  }
  get dashboardPageNumbers(): number[] {
    return buildPageWindow(this.dashboardTotalPages, this.dashboardPage);
  }
  // Exposed for the template: the jump-to-page input only appears once pages are
  // collapsed behind a "…" (more pages than the windowed bar can show).
  readonly dashboardPageWindowMax = PAGE_WINDOW_MAX;

  dashboardJumpToPage(event: Event) {
    const input = event.target as HTMLInputElement;
    const n = parseInt(input.value, 10);
    const target = isNaN(n) ? this.dashboardPage + 1 : Math.min(Math.max(n, 1), this.dashboardTotalPages);
    input.value = String(target);
    this.dashboardGoToPage(target - 1);
  }
  get dashboardPagedReports(): CfgTmplFileInfo[] {
    return this.dashboardFilteredReports.slice(this.dashboardPageStart, this.dashboardPageEnd);
  }

  onDashboardSearchChange(term: string) {
    this.dashboardSearchSubject.next(term ?? '');
  }

  dashboardGoToPage(i: number) {
    this.dashboardPage = i;
  }
  dashboardPrevPage() {
    if (this.dashboardPage > 0) this.dashboardPage--;
  }
  dashboardNextPage() {
    if (this.dashboardPage < this.dashboardTotalPages - 1) this.dashboardPage++;
  }

  async refreshDashboards(): Promise<void> {
    if (this.isDashboardRefreshing) return;
    this.isDashboardRefreshing = true;
    try {
      this.settingsService.configurationFiles =
        await this.settingsService.loadAllReports({ forceReload: true });
      this.applyDashboardFilter();
    } finally {
      this.isDashboardRefreshing = false;
    }
  }

  /** Rebuild dashboardReports respecting the "Show sample connections & cubes" toggle and search. */
  applyDashboardFilter(): void {
    const all = this.settingsService.configurationFiles.filter(
      (r) => r.dsInputType === 'ds.dashboard'
    );
    this.dashboardReports = this.settingsService.showSamples
      ? all
      : all.filter((r) => r.type !== 'config-samples');

    // Apply search filter
    const term = (this.dashboardSearchTerm || '').trim().toLowerCase();
    this.dashboardFilteredReports = term
      ? this.dashboardReports.filter((r) =>
          (r.templateName || r.folderName || '').toLowerCase().includes(term)
        )
      : [...this.dashboardReports];

    // Reset to first page if current page is now out of range
    if (this.dashboardPage >= this.dashboardTotalPages) {
      this.dashboardPage = 0;
    }
  }

  protected processingService     = inject(ProcessingService);
  protected apiService            = inject(ApiService);
  protected jobsService           = inject(JobsService);
  protected systemService         = inject(SystemService);
  protected settingsService       = inject(ConfigurationRepository);
  protected appsManagerService    = inject(AppsManagerService);
  protected confirmService        = inject(ConfirmService);
  protected infoService           = inject(InfoService);
  protected messagesService       = inject(ToastrMessagesService);
  protected route                 = inject(ActivatedRoute);
  protected router                = inject(Router);
  protected changeDetectorRef     = inject(ChangeDetectorRef);
  protected storeService          = inject(StateStoreService);
  protected dslService            = inject(DslService);
  protected dashboardService      = inject(DashboardService);
  protected executionStatsService = inject(ExecutionStatsService);
  protected samplesService        = inject(SamplesService);
  protected sanitizer             = inject(DomSanitizer);
  protected reportsService        = inject(ReportsService);
  protected authService           = inject(AuthService);

  ngOnDestroy() {
    this.reportDataResult = null;
    this.isReportDataLoading = false;
  }

  // ==========================================================================
  //  Lifecycle & route initialization
  // ==========================================================================

  /**
   * Normalize a config file path for CLI execution.
   * Ensures the path includes the PORTABLE_EXECUTABLE_DIR_PATH prefix.
   */
  private normalizeConfigPath(configFilePath: string): string {
    if (!configFilePath) return configFilePath;
    const slashed = Utilities.slash(configFilePath);
    if (slashed.includes('PORTABLE_EXECUTABLE_DIR_PATH')) return slashed;
    return slashed.replace('/config/', 'PORTABLE_EXECUTABLE_DIR_PATH/config/');
  }

  /**
   * Upload a single input file and return the uploaded file path.
   * Returns null if upload fails.
   */
  private async uploadInputFile(
    inputFile: any,
    inputFileName: string,
  ): Promise<string | null> {
    const formData = new FormData();
    formData.append('files', inputFile, inputFileName);
    const uploadedFilesInfo = await this.jobsService.uploadInputFiles(formData);
    if (!uploadedFilesInfo || !uploadedFilesInfo.length) return null;
    return uploadedFilesInfo[0].filePath;
  }

  async ngOnInit() {
    // Backend loads are BEST-EFFORT: the REST backend (:9090) is down whenever Java
    // isn't installed (the prerequisite screen), so these calls reject. Each is
    // swallowed so ngOnInit always reaches the route.params subscription below, which
    // builds the tabset via refreshTabs() — without this the content renders blank.
    // The burst tab's Java state comes from Electron's _getSystemInfo (IPC), not the
    // REST backend, so the "Java not found / Install Java" block still renders.
    const safe = async (label: string, op: () => Promise<any>): Promise<any> => {
      try {
        return await op();
      } catch (err) {
        console.warn(`[RB] processing ngOnInit: ${label} failed (backend likely down) — continuing`, err);
        return undefined;
      }
    };

    this.cmsPortalApp = [await safe('getAppById', () => this.appsManagerService.getAppById('cms-webportal'))];

    this.settingsService.currentConfigurationTemplateName = '';
    this.settingsService.currentConfigurationTemplatePath = '';
    delete this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport;

    // Connections are REPORT_AUTHOR. Nothing an operator can see on this screen uses them, so asking
    // would only produce a refusal for a request they never made.
    if (this.authService.canEditReports()) {
      await safe('loadAllConnections', () => this.settingsService.loadAllConnections());
    }
    this.settingsService.configurationFiles =
      (await safe('loadAllReports', () => this.settingsService.loadAllReports({ forceReload: true }))) ?? [];
    // Dashboard search debounce
    this.dashboardSearchSubject
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((term) => {
        this.dashboardSearchTerm = term;
        this.dashboardPage = 0;
        this.applyDashboardFilter();
      });

    this.applyDashboardFilter();
    await safe('fillSamplesNotes', () => this.samplesService.fillSamplesNotes());

    // Reload dashboard list when the user toggles "Show sample connections & cubes".
    // BehaviorSubject fires the current value synchronously on subscribe — skip
    // that first emission since we already loaded above.
    let firstEmission = true;
    this.settingsService.showSamples$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (firstEmission) {
          firstEmission = false;
          return;
        }
        this.applyDashboardFilter();
        this.changeDetectorRef.detectChanges();
      });

    this.route.params
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(async (params) => { await this.handleRouteParams(params); });

    this.xmlSettings =
      (await safe('loadReportSettings', () => this.reportsService.loadReportSettings('burst'))) ?? this.xmlSettings;
    if (this.xmlSettings?.documentburster?.settings)
      this.processingService.procMergeBurstInfo.mergedFileName =
        this.xmlSettings.documentburster.settings.mergefilename;
  }

  private async handleRouteParams(params: any) {
    const processingMode = this.detectProcessingMode(params);

    this.currentLeftMenu = params.leftMenu || 'burstMenuSelected';

    if (this.currentLeftMenu === 'qualityMenuSelected') {
      this.initQualityAssuranceFromParams(params);
    } else {
      this.initProcessingFromParams(params, processingMode);
    }

    this.refreshTabs();
    this.activateTabForMode(processingMode);
    this.changeDetectorRef.detectChanges();
  }

  private detectProcessingMode(params: any): string {
    this.processingService.procReportingMailMergeInfo.isSample = false;
    this.processingService.procBurstInfo.isSample = false;

    if (params.prefilledSelectedMailMergeClassicReport) {
      this.processingService.procReportingMailMergeInfo.isSample = true;
      this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport =
        this.settingsService
          .getMailMergeConfigurations({ samples: true })
          .find((c: CfgTmplFileInfo) =>
            c.filePath.includes(params.prefilledSelectedMailMergeClassicReport),
          );
      if (this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport) {
        this.loadSelectedReportDetails(
          this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport,
        );
      }
      return 'processing-sample-generate';
    }

    if (params.prefilledInputFilePath) {
      this.processingService.procBurstInfo.isSample = true;
      return 'processing-sample-burst';
    }

    return 'processing';
  }

  private initQualityAssuranceFromParams(params: any) {
    if (params.prefilledInputFilePath)
      this.processingService.procQualityAssuranceInfo.prefilledInputFilePath = params.prefilledInputFilePath;
    if (params.prefilledConfigurationFilePath)
      this.processingService.procQualityAssuranceInfo.prefilledConfigurationFilePath = params.prefilledConfigurationFilePath;
    if (params.whichAction)
      this.processingService.procQualityAssuranceInfo.whichAction = params.whichAction;

    interval(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { this.checkIfTestEmailServerIsStarted(); });
  }

  private initProcessingFromParams(params: any, processingMode: string) {
    if (processingMode === 'processing-sample-burst' || processingMode === 'processing-sample-generate') {
      if (this.currentLeftMenu !== 'mergeBurstMenuSelected') {
        if (processingMode === 'processing-sample-burst')
          this.processingService.procBurstInfo.prefilledInputFilePath = params.prefilledInputFilePath;
        if (processingMode === 'processing-sample-generate')
          this.processingService.procReportingMailMergeInfo.prefilledInputFilePath = params.prefilledInputFilePath;
      }

      if (this.currentLeftMenu === 'mergeBurstMenuSelected') {
        this.initMergeBurstFromParams(params);
      }
    }

    if (processingMode === 'processing-sample-burst')
      this.processingService.procBurstInfo.prefilledConfigurationFilePath = params.prefilledConfigurationFilePath;
    if (processingMode === 'processing-sample-generate')
      this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath = params.prefilledSelectedMailMergeClassicReport;
  }

  private initMergeBurstFromParams(params: any) {
    let filePath = params.prefilledInputFilePath;
    this.processingService.procMergeBurstInfo.shouldBurstResultedMergedFile =
      filePath.endsWith('#burst-merged-file');

    if (this.processingService.procMergeBurstInfo.shouldBurstResultedMergedFile)
      filePath = filePath.replace('#burst-merged-file', '');

    filePath.split('#').forEach((fp: string) => {
      this.processingService.procMergeBurstInfo.inputFiles.push({
        name: Utilities.basename(fp),
        path: fp,
      });
    });
  }

  private activateTabForMode(processingMode: string) {
    this.activeTabIdx = processingMode === 'processing-sample-generate' ? 1 : 0;
  }

  // ==========================================================================
  //  Tab & dashboard view state
  // ==========================================================================

  refreshTabs() {
    this.visibleTabs = [];
    this.changeDetectorRef.detectChanges();

    let visibleTabsIds = this.MENU_SELECTED_X_VISIBLE_TABS.find((item) => {
      return item.selectedMenu === this.currentLeftMenu;
    }).visibleTabs;

    const mailMergeConfigurations =
      this.settingsService.getMailMergeConfigurations({
        samples: this.processingService.procReportingMailMergeInfo.isSample,
      });

    this.numberOfGenerateReportsConfigured =
      mailMergeConfigurations?.length || 0;

    // Explore Data & Build Dashboards and Customer Portal are authoring screens that happen to live
    // under Processing — the dashboards they list are served by /api/canvases, which is
    // REPORT_AUTHOR. An operator would see two tabs whose every panel came back empty or refused, so
    // they do not get the tabs at all.
    if (!this.authService.canEditReports()) {
      visibleTabsIds = visibleTabsIds.filter(
        (id) => id !== 'cmsWebPortalTab' && id !== 'customerPortalTab',
      );
    }

    this.visibleTabs = this.ALL_TABS.filter((item) =>
      visibleTabsIds.includes(item.id),
    ).map((tab) => ({
      ...tab,
      active: false,
    }));
  }

  // ==========================================================================
  //  Input file handling (upload + selection)
  // ==========================================================================

  onBurstFileSelected(event: Event) {
    const target = event.target as HTMLInputElement;

    // Set burst info
    this.processingService.procBurstInfo.inputFile = target.files[0];
    this.processingService.procBurstInfo.inputFileName = target.files[0].name;
    this.processingService.procBurstInfo.isSample = false;
    this.processingService.procBurstInfo.prefilledInputFilePath = '';

    // Set QA info
    this.processingService.procQualityAssuranceInfo.inputFile =
      this.processingService.procBurstInfo.inputFile;
    this.processingService.procQualityAssuranceInfo.inputFileName =
      this.processingService.procBurstInfo.inputFileName;
    this.processingService.procQualityAssuranceInfo.prefilledInputFilePath = '';
    // Bursting a file is never about a report — drop any name a previous report selection left, or
    // the QA tab would label this file's test run with that stale report.
    this.processingService.procQualityAssuranceInfo.reportName = '';
    this.processingService.procQualityAssuranceInfo.whichAction = 'burst';
  }

  resetProcInfo() {
    this.processingService.procBurstInfo.inputFile = null;
    this.processingService.procBurstInfo.prefilledInputFilePath = null;

    this.processingService.procBurstInfo.inputFileName = '';

    this.processingService.procBurstInfo.prefilledConfigurationFilePath = '';
    this.processingService.procBurstInfo.isSample = false;

    this.processingService.procQualityAssuranceInfo.inputFile = null;
    this.processingService.procQualityAssuranceInfo.inputFileName = '';
    this.processingService.procQualityAssuranceInfo.reportName = '';
    this.processingService.procQualityAssuranceInfo.prefilledInputFilePath = '';
    this.processingService.procQualityAssuranceInfo.params = undefined;
    this.processingService.procQualityAssuranceInfo.paramRows = undefined;

    this.processingService.procMergeBurstInfo.inputFiles = [];
    this.processingService.procMergeBurstInfo.inputFilesNames = [];
    this.processingService.procMergeBurstInfo.shouldBurstResultedMergedFile =
      false;
    this.processingService.procMergeBurstInfo.mergedFileName = 'merged.pdf';

    this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport =
      null;

    // Reset View Data state so rb-tabulator isn't rendered with null reportId
    this.showViewDataTabulator = false;
    this.isViewDataLoading = false;
    this.viewDataResult = null;

    this.processingService.procReportingMailMergeInfo.inputFile = null;
    this.processingService.procReportingMailMergeInfo.inputFileName = '';

    this.processingService.procReportingMailMergeInfo.prefilledInputFilePath =
      '';
    this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath =
      '';

    this.clearAllFileInputs();
  }

  private clearAllFileInputs(): void {
    if (this.burstFileUploadInput?.nativeElement) this.burstFileUploadInput.nativeElement.value = '';
    if (this.reportingFileUploadInput?.nativeElement) this.reportingFileUploadInput.nativeElement.value = '';
    if (this.qaFileUploadInput?.nativeElement) this.qaFileUploadInput.nativeElement.value = '';
    if (this.mergeFilesUploadInput?.nativeElement) this.mergeFilesUploadInput.nativeElement.value = '';
  }

  async onMailMergeClassicReportFileSelected(event: Event) {
    const target = event.target as HTMLInputElement;

    this.processingService.procReportingMailMergeInfo.inputFile =
      target.files[0];
    this.processingService.procReportingMailMergeInfo.inputFileName =
      this.processingService.procReportingMailMergeInfo.inputFile.name;

    this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath =
      Utilities.slash(
        this.processingService.procReportingMailMergeInfo
          .selectedMailMergeClassicReport.filePath,
      );

    this.processingService.procQualityAssuranceInfo.inputFile =
      this.processingService.procReportingMailMergeInfo.inputFile;
    this.processingService.procQualityAssuranceInfo.inputFileName =
      this.processingService.procReportingMailMergeInfo.inputFileName;

    this.processingService.procQualityAssuranceInfo.prefilledConfigurationFilePath =
      this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath;

    this.processingService.procQualityAssuranceInfo.whichAction =
      'csv-generate-reports';
  }

  // ==========================================================================
  //  Job submission — Burst / Generate / Merge / QA
  // ==========================================================================

  private blockedByDirtyLogs(): boolean {
    if (!this.executionStatsService.logStats.foundDirtyLogFiles) return false;
    this.infoService.showInformation({
      message: 'Log files are not empty. You need to press the Clear Logs button first.',
    });
    return true;
  }

  private async confirmAndStartJob(
    question: string,
    workingOnLabel: string,
    jobAction: () => void | Promise<void>,
  ): Promise<void> {
    this.confirmService.askConfirmation({
      message: question,
      confirmAction: async () => {
        this.messagesService.showInfo(
          `Working on ${workingOnLabel}. Please wait.`, '', { messageClass: 'java-started' },
        );
        await jobAction();
        this.resetProcInfo();
      },
    });
  }

  doBurst() {
    if (this.blockedByDirtyLogs()) return;

    if (this.processingService.procBurstInfo.isSample) {
      this.processingService.procBurstInfo.inputFileName = Utilities.basename(
        this.processingService.procBurstInfo.prefilledInputFilePath,
      );
    }
    const dialogQuestion = `Burst file ${this.processingService.procBurstInfo.inputFileName}?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        let inputFilePath =
          this.processingService.procBurstInfo.prefilledInputFilePath;
        let configFilePath =
          this.processingService.procBurstInfo.prefilledConfigurationFilePath;

        if (!this.processingService.procBurstInfo.isSample) {
          const uploaded = await this.uploadInputFile(
            this.processingService.procBurstInfo.inputFile,
            this.processingService.procBurstInfo.inputFileName,
          );
          if (!uploaded) return;
          inputFilePath = uploaded;
        }

        this.messagesService.showInfo(
          'Working on ' + this.processingService.procBurstInfo.inputFileName + '. Please wait.',
          '', { messageClass: 'java-started' },
        );

        const burstReportId = configFilePath
          ? Utilities.basename(Utilities.dirname(configFilePath))
          : undefined;

        const { jobId: burstJobId } = await this.jobsService.submitJob('burst', {
          inputFile: inputFilePath,
          reportId: burstReportId,
        });
        this.executionStatsService.jobStats.currentJobId = burstJobId;

        this.resetProcInfo();
      },
    });
  }

  doGenerateReports() {
    if (this.blockedByDirtyLogs()) return;

    const selectedReport =
      this.processingService.procReportingMailMergeInfo
        .selectedMailMergeClassicReport;
    const doesSelectedReportRequiresAnInputFile =
      this.requiresInputFile();

    if (this.processingService.procReportingMailMergeInfo.isSample) {
      if (doesSelectedReportRequiresAnInputFile)
        this.processingService.procReportingMailMergeInfo.inputFileName =
          Utilities.basename(
            this.processingService.procReportingMailMergeInfo
              .prefilledInputFilePath,
          );
    }
    let dialogQuestion = `Burst file ${this.processingService.procReportingMailMergeInfo.inputFileName}?`;

    if (!this.requiresInputFile())
      dialogQuestion = `Burst report ${selectedReport.templateName}?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {

        let inputFilePath = '';

        if (doesSelectedReportRequiresAnInputFile) {
          inputFilePath =
            this.processingService.procReportingMailMergeInfo
              .prefilledInputFilePath;
          if (!this.processingService.procReportingMailMergeInfo.isSample) {
            const uploaded = await this.uploadInputFile(
              this.processingService.procReportingMailMergeInfo.inputFile,
              this.processingService.procReportingMailMergeInfo.inputFileName,
            );
            if (!uploaded) return;
            inputFilePath = uploaded;
          }
        }

        this.messagesService.showInfo(
          'Working on ' + this.processingService.procReportingMailMergeInfo.inputFileName + '. Please wait.',
          '', { messageClass: 'java-started' },
        );

        // Determine the input: either a file path (CSV/Excel) or the template name (SQL/Script/Jasper)
        let input = inputFilePath || undefined;
        if (!input && (selectedReport.dsInputType === 'ds.sqlquery' || selectedReport.dsInputType === 'ds.scriptfile' || selectedReport.dsInputType === 'ds.jasper' || selectedReport.dsInputType === 'ds.jasperlegacy')) {
          input = selectedReport.templateName;
        }

        const { jobId: generateJobId } = await this.jobsService.submitJob('generate', {
          reportId: selectedReport.folderName,
          input,
          params: this.paramsToSend(),
          // a report whose parameters loop multiple rows: one document per CSV row
          paramRows: this.paramRowsToSend(),
        });
        this.executionStatsService.jobStats.currentJobId = generateJobId;

        this.resetProcInfo();
      },
    });
  }

  // ==========================================================================
  //  Merge file list management
  // ==========================================================================

  doMergeBurst() {
    if (this.blockedByDirtyLogs()) return;

    const dialogQuestion = 'Post a new job?';

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        let mergeFiles: string[] = [];

        if (!this.processingService.procBurstInfo.isSample) {
          const formData = new FormData();
          this.processingService.procMergeBurstInfo.inputFiles.forEach(
            (inputFile, index) => {
              formData.append('files', inputFile.file, inputFile.name);
            },
          );

          const uploadedFilesInfo = await this.jobsService.uploadInputFiles(formData);
          if (!uploadedFilesInfo || !uploadedFilesInfo.length) {
            return;
          }

          mergeFiles = uploadedFilesInfo.map((fileInfo: { filePath: string }) => fileInfo.filePath);
        } else if (this.processingService.procBurstInfo.isSample) {
          mergeFiles = this.processingService.procMergeBurstInfo.inputFiles.map(
            (fileInfo: { path: string }) => fileInfo.path,
          );
        }

        this.messagesService.showInfo(
          'Working on ' + this.processingService.procMergeBurstInfo.mergedFileName + '. Please wait.',
          '', { messageClass: 'java-started' },
        );

        const { jobId: mergeJobId } = await this.jobsService.submitJob('merge', {
          files: mergeFiles,
          outputName: this.processingService.procMergeBurstInfo.mergedFileName,
          burst: this.processingService.procMergeBurstInfo.shouldBurstResultedMergedFile,
        });
        this.executionStatsService.jobStats.currentJobId = mergeJobId;

        this.resetProcInfo();
      },
    });
  }

  onFilesAdded(event: Event) {
    const target = event.target as HTMLInputElement;
    const files = Array.from(target.files);

    files.forEach((file) => {
      this.processingService.procMergeBurstInfo.inputFiles.push({
        id: this.processingService.procMergeBurstInfo.inputFiles.length,
        name: file.name,
        file: file,
      });
    });

    target.value = '';
  }

  onFileSelected(file: { id: string }) {
    this.processingService.procMergeBurstInfo.inputFiles.forEach((each) => {
      if (each.id === file.id) {
        each.selected = true;
        this.processingService.procMergeBurstInfo.selectedFile = file;
      } else {
        each.selected = false;
      }
    });
  }

  onSelectedFileDelete() {
    const dialogQuestion = 'Delete selected item?';

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: () => {
        _.remove(
          this.processingService.procMergeBurstInfo.inputFiles,
          (o) =>
            o.id === this.processingService.procMergeBurstInfo.selectedFile.id,
        );
      },
    });
  }

  onSelectedFileUp() {
    const index = _.indexOf(
      this.processingService.procMergeBurstInfo.inputFiles,
      this.processingService.procMergeBurstInfo.selectedFile,
    );

    if (index > 0) {
      this.moveItemInArray(
        this.processingService.procMergeBurstInfo.inputFiles,
        index,
        index - 1,
      );
      this.onFileSelected(
        this.processingService.procMergeBurstInfo.selectedFile,
      );
    }
  }

  onSelectedFileDown() {
    const index = _.indexOf(
      this.processingService.procMergeBurstInfo.inputFiles,
      this.processingService.procMergeBurstInfo.selectedFile,
    );

    if (
      index <
      this.processingService.procMergeBurstInfo.inputFiles.length - 1
    ) {
      this.moveItemInArray(
        this.processingService.procMergeBurstInfo.inputFiles,
        index,
        index + 1,
      );
      this.onFileSelected(
        this.processingService.procMergeBurstInfo.selectedFile,
      );
    }
  }

  onClearFiles() {
    const dialogQuestion = 'Clear all items?';

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: () => {
        this.processingService.procMergeBurstInfo.inputFiles = [];
      },
    });
  }

  async saveMergedFileSetting() {
    // Remembering the name for next time is a settings write, and settings are REPORT_AUTHOR. The
    // merge itself is unaffected — the name travels with the job (`outputName`), so an operator types
    // it, runs it, and gets exactly the file they asked for. Only the "remember it" part is skipped,
    // silently, because there is nothing here for them to be told.
    if (!this.authService.canEditReports()) return;

    const xmlSettings = await this.reportsService.loadReportSettings('burst');

    xmlSettings.documentburster.settings.mergefilename =
      this.processingService.procMergeBurstInfo.mergedFileName;

    this.reportsService.saveReportSettings('burst', xmlSettings);
  }

  moveItemInArray<T>(array: T[], from: number, to: number): void {
    array.splice(to, 0, array.splice(from, 1)[0]);
  }

  onQAFileSelected(event: Event) {
    const target = event.target as HTMLInputElement;
    this.processingService.procQualityAssuranceInfo.inputFile = target.files[0];
    this.processingService.procQualityAssuranceInfo.inputFileName =
      this.processingService.procQualityAssuranceInfo.inputFile.name;
    // A file picked here is a file to burst, like onBurstFileSelected - drop what a previously selected
    // report armed, or the test would run generate for that report instead of bursting this file.
    this.processingService.procQualityAssuranceInfo.reportName = '';
    this.processingService.procQualityAssuranceInfo.whichAction = 'burst';
  }

  doRunTest() {
    if (this.blockedByDirtyLogs()) return;

    if (this.processingService.procBurstInfo.isSample) {
      this.processingService.procQualityAssuranceInfo.inputFileName =
        Utilities.basename(
          this.processingService.procQualityAssuranceInfo
            .prefilledInputFilePath,
        );
    }

    // A report with no input file (ds.scriptfile / ds.sqlquery / ds.jasper) is tested as itself, so
    // name the report rather than a file that does not exist. Mirrors doGenerateReports, which
    // already asks "Burst report X?" instead of "Burst file X?" for exactly these report types.
    const qaReportId = Utilities.basename(
      Utilities.dirname(
        this.processingService.procQualityAssuranceInfo
          .prefilledConfigurationFilePath,
      ),
    );
    const dialogQuestion = this.processingService.procQualityAssuranceInfo
      .inputFileName
      ? `Test file ${this.processingService.procQualityAssuranceInfo.inputFileName}?`
      : `Test report ${qaReportId}?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        let inputFilePath =
          this.processingService.procQualityAssuranceInfo
            .prefilledInputFilePath;
        const configFilePath =
          this.processingService.procQualityAssuranceInfo
            .prefilledConfigurationFilePath;

        // Handle file upload if needed — only when there IS a file. A report that takes no input
        // file has nothing to upload, and uploading `undefined` would fail the whole QA run.
        if (
          !this.processingService.procBurstInfo.isSample &&
          this.processingService.procQualityAssuranceInfo.inputFile
        ) {
          const uploaded = await this.uploadInputFile(
            this.processingService.procQualityAssuranceInfo.inputFile,
            this.processingService.procQualityAssuranceInfo.inputFileName,
          );
          if (uploaded) {
            inputFilePath = uploaded;
          }
        }

        // Build QA testing params
        const qaMode = this.processingService.procQualityAssuranceInfo.mode;
        const qaParams: any = { inputFile: inputFilePath };

        if (qaMode === 'ta') {
          qaParams.testAll = true;
        } else if (qaMode === 'tl') {
          qaParams.testList = this.processingService.procQualityAssuranceInfo.listOfTokens
            .toString()
            .replace(/, +/g, ',');
        } else if (qaMode === 'tr') {
          qaParams.testRandom = Number(this.processingService.procQualityAssuranceInfo.numberOfRandomTokens);
        }

        // Resolve reportId for generate QA
        if (this.processingService.procQualityAssuranceInfo.whichAction === 'csv-generate-reports' && configFilePath) {
          qaParams.reportId = Utilities.basename(Utilities.dirname(configFilePath));
          // the values typed in Generate Reports (its form or CSV rows): the test makes the documents Generate would
          qaParams.params = this.processingService.procQualityAssuranceInfo.params;
          qaParams.paramRows = this.processingService.procQualityAssuranceInfo.paramRows;
        }

        this.messagesService.showInfo(
          'Working on ' +
            (inputFilePath ? Utilities.basename(inputFilePath) : qaReportId) +
            '. Please wait.',
          '', { messageClass: 'java-started' },
        );

        // Execute via REST — burst or generate with QA params
        let qaJobId: string;
        if (this.processingService.procQualityAssuranceInfo.whichAction === 'burst') {
          ({ jobId: qaJobId } = await this.jobsService.submitJob('burst', qaParams));
        } else {
          ({ jobId: qaJobId } = await this.jobsService.submitJob('generate', { ...qaParams, input: inputFilePath }));
        }
        this.executionStatsService.jobStats.currentJobId = qaJobId;

        this.resetProcInfo();
      },
    });
  }

  selectQualityAssuranceMode(mode) {
    switch (mode) {
      case 'tl':
        document.getElementById('listOfTokens').focus();
        break;
      case 'tr':
        document.getElementById('numberOfRandomTokens').focus();
        break;
      case 'listOfTokens':
        this.processingService.procQualityAssuranceInfo.mode = 'tl';
        break;
      case 'numberOfRandomTokens':
        this.processingService.procQualityAssuranceInfo.mode = 'tr';
        break;
      default:
        document.getElementById('listOfTokens').focus();
        this.processingService.procQualityAssuranceInfo.mode = 'ta';
    }
  }

  runTestShouldBeDisabled() {
    let disableRunTest = true;

    // Is there anything to test? An input file — or, for a report that takes none (ds.scriptfile /
    // ds.sqlquery / ds.jasper), the report itself. Demanding a file here is what left Run Test dead
    // for those reports: they never have one, so the mode switch below never ran and the button
    // stayed disabled no matter what the user picked.
    let hasSubjectToTest = false;
    if (
      this.processingService.procQualityAssuranceInfo.inputFile ||
      (this.processingService.procBurstInfo.isSample &&
        this.processingService.procQualityAssuranceInfo.prefilledInputFilePath) ||
      this.qaIsReportOnly()
    ) {
      hasSubjectToTest = true;
    }

    if (hasSubjectToTest) {
      switch (this.processingService.procQualityAssuranceInfo.mode) {
        case 'ta':
          disableRunTest = false;
          break;
        case 'tl':
          if (this.processingService.procQualityAssuranceInfo.listOfTokens) {
            disableRunTest = false;
          }
          break;
        case 'tr':
          if (
            Utilities.isPositiveInteger(
              this.processingService.procQualityAssuranceInfo
                .numberOfRandomTokens,
            )
          ) {
            disableRunTest = false;
          }
          break;
        default:
          disableRunTest = true;
      }
    }
    return disableRunTest;
  }

  // ==========================================================================
  //  Test Email Server (MailHog start/stop)
  // ==========================================================================

  async checkIfTestEmailServerIsStarted() {
    let testEmailServerStatus = 'stopped';
    const qaEmailServerStarted = await this.systemService.checkUrl(
      encodeURIComponent(
        this.xmlSettings.documentburster.settings.qualityassurance.emailserver
          .weburl,
      ),
    );

    if (qaEmailServerStarted) testEmailServerStatus = 'started';

    if (
      this.processingService.procQualityAssuranceInfo.testEmailServerStatus !==
      testEmailServerStatus
    )
      this.processingService.procQualityAssuranceInfo.testEmailServerStatus =
        testEmailServerStatus;
  }

  doStartStopTestEmailServer(command: string) {
    let dialogQuestion = 'Start Test Email Server?';

    if (command === 'shut') {
      dialogQuestion = 'Stop Test Email Server?';
    }

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        this.processingService.procQualityAssuranceInfo.testEmailServerStatus =
          'starting';
        if (command === 'shut') {
          this.processingService.procQualityAssuranceInfo.testEmailServerStatus =
            'stopping';
        }

        const action = command === 'shut' ? 'shut' : 'start';
        this.messagesService.showInfo('Working ... Please wait.', '', { messageClass: 'java-started' });

        // Fire and forget — startTestEmailServer.bat runs MailHog in the foreground
        // so the HTTP response never returns while MailHog is running.
        const endpoint = command === 'shut' ? '/system/test-email-server/stop' : '/system/test-email-server/start';
        this.apiService.post(endpoint).catch(() => {});

        // Poll until the email server reaches the expected state
        const expectedStatus = command === 'shut' ? 'stopped' : 'started';
        for (let i = 0; i < 30; i++) {
          await new Promise(r => setTimeout(r, 1000));
          await this.checkIfTestEmailServerIsStarted();
          if (this.processingService.procQualityAssuranceInfo.testEmailServerStatus === expectedStatus) break;
        }
        this.messagesService.showSuccess('Done', '', { messageClass: 'java-exited' });
      },
    });
  }

  // ==========================================================================
  //  Job control — resume / cancel
  // ==========================================================================

  doResumeJob(jobFilePath: string) {
    if (this.blockedByDirtyLogs()) return;

    const dialogQuestion = 'Resume processing this job?';

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        this.executionStatsService.jobStats.jobsToResume = [];

        this.messagesService.showInfo(
          'Working on ' + Utilities.basename(jobFilePath) + '. Please wait.',
          '', { messageClass: 'java-started' },
        );

        const { jobId: resumedJobId } = await this.jobsService.resumeJobFile(jobFilePath);
        this.executionStatsService.jobStats.currentJobId = resumedJobId;
      },
    });
  }

  clearResumeJob(jobFilePath: string) {
    const dialogQuestion = 'Clear this job?';

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        await this.jobsService.clearResumeJobFile(jobFilePath);
        this.messagesService.showInfo('Job was cleared.');
        this.executionStatsService.jobStats.jobsToResume = [];
      },
    });
  }

  // ==========================================================================
  //  Report parameter form handling
  // ==========================================================================

  reportParamsValid = false;
  reportParamsValues: { [key: string]: any } = {};

  reportDataResult: ReportDataResult | null = null;
  isReportDataLoading = false;

  // View Data — Mode 2 (self-fetch) state
  isViewDataLoading = false;
  showViewDataTabulator = false;
  viewDataParams: { [key: string]: string } = {};
  viewDataResult: { executionTimeMs: number; totalRows: number } | null = null;

  onReportParamsValidChange(event: Event) {
    // Web component emits CustomEvent with data in .detail
    const isValid = (event as CustomEvent<boolean>).detail;
    this.reportParamsValid = isValid;
    this.changeDetectorRef.detectChanges();
  }

  onReportParamsValuesChange(event: Event) {
    // Web component emits CustomEvent with data in .detail
    const values = (event as CustomEvent<{ [key: string]: any }>).detail;
    this.reportParamsValues = values;
    this.armQualityAssuranceWithTheValues();
  }

  /** The form's values as Generate sends them: none when the report takes no parameters. */
  private paramsToSend(): Record<string, string> | undefined {
    if (!this.requiresParameters() || !this.reportParamsValues || Object.keys(this.reportParamsValues).length === 0)
      return undefined;
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.reportParamsValues)) params[key] = String(value);
    return params;
  }

  /** The CSV rows as Generate sends them: only for a report whose parameters loop multiple rows. */
  private paramRowsToSend(): Record<string, string>[] | undefined {
    return this.loopsMultipleRows() ? this.paramRowsObjects() : undefined;
  }

  /**
   * Quality Assurance tests what Generate would make, so it takes the values in Generate Reports with it, kept
   * current as they are typed: its own screen has no form and no rows, and the values are gone once it opens.
   */
  private armQualityAssuranceWithTheValues() {
    this.processingService.procQualityAssuranceInfo.params = this.paramsToSend();
    this.processingService.procQualityAssuranceInfo.paramRows = this.paramRowsToSend();
  }

  groupReportsByType(report: any) {
    if (report.type === 'config-jasper-reports') return 'JasperReports';
    if (report.type === 'config-jasper-legacy-reports') return 'JasperReports (legacy)';
    if (report.type === 'config-reports') return 'Reports';
    return 'Samples';
  }

  viewDataTabulatorTable: any = null;
  viewDataHasActiveFilters = false;

  onTabReady(event?: any) {
    const detail = event?.detail || event;
    if (detail?.table) {
      this.viewDataTabulatorTable = detail.table;
    }
  }

  onTabError(msg: string) {
  }

  onViewDataFiltered(event: any) {
    const detail = event?.detail || event;
    const filters = detail?.filters || [];
    this.viewDataHasActiveFilters = filters.length > 0;
    this.changeDetectorRef.detectChanges();
  }

  clearAllViewDataFilters() {
    this.confirmService.askConfirmation({
      message: 'Clear All Filters?',
      confirmAction: () => {
        if (this.viewDataTabulatorTable) {
          this.viewDataTabulatorTable.clearHeaderFilter();
        }
      },
    });
  }

  getTabulatorColumns(
    columnNames: string[],
  ): { title: string; field: string }[] {
    if (!columnNames || !Array.isArray(columnNames)) {
      return [];
    }

    return columnNames
      .map((name) => {
        if (typeof name !== 'string') {
          console.warn('Invalid column name:', name);
          return null;
        }
        return {
          title: name.replace(/([A-Z])/g, ' $1').trim(),
          field: name,
        };
      })
      .filter(Boolean); // Remove any null values
  }

  // ==========================================================================
  //  Sample mode (Try It / Learn More / visibility toggle)
  // ==========================================================================

  async doShowSamplesLearnMoreModal(clickedSample: SampleInfo) {
    this.modalSampleInfo.id = clickedSample.id;

    this.modalSampleInfo.title = clickedSample.name;

    this.modalSampleInfo.capReportSplitting = clickedSample.capReportSplitting;
    this.modalSampleInfo.capReportDistribution =
      clickedSample.capReportDistribution;
    this.modalSampleInfo.capReportGenerationMailMerge =
      clickedSample.capReportGenerationMailMerge;

    this.modalSampleInfo.notes = clickedSample.notes;

    this.modalSampleInfo.configurationFilePath =
      clickedSample.configurationFilePath;

    this.modalSampleInfo.configurationFileName =
      clickedSample.configurationFileName;

    const inputDetailsHTML = this.samplesService.getInputHtml(
      clickedSample.id,
      true,
    );

    this.modalSampleInfo.inputDetails =
      this.sanitizer.bypassSecurityTrustHtml(inputDetailsHTML);

    this.modalSampleInfo.outputDetails = this.sanitizer.bypassSecurityTrustHtml(
      this.samplesService.getOutputHtml(clickedSample.id, true),
    );

    this.modalSampleInfo.documentation = clickedSample.documentation;

    this.isModalSamplesLearnMoreVisible = true;
  }

  async doCloseSamplesLearnMoreModal() {
    this.isModalSamplesLearnMoreVisible = false;
  }

  onSampleClick(clickedSample: { id: string }, ev?: MouseEvent) {
    for (const sample of this.samplesService.samples) {
      sample.activeClicked = sample.id === clickedSample.id ? true : false;
    }

    // Under e2e, Playwright's click('#tr…') dispatches a real mouse event at
    // the row's geometric center; if that pixel sits inside the <a target="_blank">
    // rendered by getInputHtml/getOutputHtml in the row's Input/Output <td>, the
    // browser delivers the click to the anchor and window.open fires as a
    // side-effect of selecting the row. Suppress that side-effect when (and only
    // when) the click coordinates match the row's geometric center — real-user
    // anchor clicks land near the anchor's own center, not the row's, so they
    // pass through and still open the file in the external browser.
    if (!this.settingsService.RUNNING_IN_E2E || !ev) return;
    const anchor = (ev.target as HTMLElement | null)?.closest('a');
    if (!anchor || anchor.getAttribute('target') !== '_blank') return;
    const tr = anchor.closest('tr');
    if (!tr) return;
    const r = tr.getBoundingClientRect();
    if (
      Math.abs(ev.clientX - (r.left + r.width / 2)) <= 3 &&
      Math.abs(ev.clientY - (r.top + r.height / 2)) <= 3
    ) {
      ev.preventDefault();
    }
  }

  getSelectedSample() {
    return this.samplesService.samples.find((sample: SampleInfo) => {
      return sample.activeClicked;
    });
  }

  doToggleSampleVisibility(visibility: string) {
    const selectedSample = this.getSelectedSample();

    let dialogQuestion = `Show '${selectedSample.name}' sample in the menu?`;

    if (visibility == 'hidden')
      dialogQuestion = `Hide '${selectedSample.name}' sample from the menu?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        await this.samplesService.toggleSampleVisibility(
          selectedSample,
          visibility,
        );
      },
    });
  }

  doHideAllSamples() {
    const dialogQuestion = `Hide all samples from the menu and other places in the user interface?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        await this.samplesService.hideAllSamples();
      },
    });
  }

  doSampleViewConfigurationFile(
    configFilePath: string,
    configFileName: string,
  ) {
    this.router.navigate(
      [
        '/configuration',
        'generalSettingsMenuSelected',
        configFilePath,
        configFileName,
      ],
      { skipLocationChange: true },
    );
  }

  /** The Make a Copy dialog: the sample it copies and the new report's name. */
  sampleCopy: { sample: SampleInfo; name: string; busy: boolean } | null = null;

  /** Make a Copy: a new report, a full copy of the sample (the server copies whatever the sample has). */
  doSampleMakeACopy(sample: SampleInfo) {
    // "24. Ad-hoc Multiple Invoices (script2manyinvoices - ...)" -> "Ad-hoc Multiple Invoices (copy)"
    const base =
      sample.name.replace(/^\s*\d+\.\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').trim() || sample.name;
    let name = `${base} (copy)`;
    for (let n = 2; this.reportFolderExists(_.kebabCase(name)); n++) name = `${base} (copy ${n})`;
    this.sampleCopy = { sample, name, busy: false };
  }

  sampleCopyFolderName(): string {
    return _.kebabCase(this.sampleCopy?.name || '');
  }

  sampleCopyExists(): boolean {
    return this.reportFolderExists(this.sampleCopyFolderName());
  }

  private reportFolderExists(folderName: string): boolean {
    return this.settingsService.configurationFiles.some((c) => c.folderName === folderName);
  }

  doCloseSampleMakeACopy() {
    this.sampleCopy = null;
  }

  async doConfirmSampleMakeACopy() {
    const copy = this.sampleCopy;
    if (!copy || copy.busy) return;
    copy.busy = true;
    try {
      const sourceReportId = Utilities.basename(Utilities.dirname(copy.sample.configurationFilePath));
      // the copy keeps the sample's capabilities, read as Configuration's Duplicate reads them
      const source = await this.reportsService.loadReportSettings(sourceReportId);
      const capabilities = source.documentburster.settings.capabilities;
      const result = await this.reportsService.duplicateReport(
        sourceReportId,
        this.sampleCopyFolderName(),
        copy.name.trim(),
        capabilities.reportdistribution,
        capabilities.reportgenerationmailmerge,
      );
      this.settingsService.configurationFiles.push(result);
      this.sampleCopy = null;
      this.router.navigate(
        ['/configuration', 'generalSettingsMenuSelected', result.filePath, result.templateName],
        { skipLocationChange: true },
      );
    } finally {
      copy.busy = false;
    }
  }

  doSampleTryIt(clickedSample: SampleInfo) {
    if (clickedSample.jobType === 'dashboard') {
      this.dashboardService.openDashboard(clickedSample.configurationFileName);
      return;
    }

    this.confirmService.askConfirmation({
      message: clickedSample.notes,
      confirmLabel: "OK and I'll click 'Burst' in the following screen",
      declineLabel: "No, I'll do it later",
      confirmAction: () => {
        this.processingService.procBurstInfo.isSample = false;
        this.processingService.procReportingMailMergeInfo.isSample = false;
        if (clickedSample.jobType === 'burst') this.navigateToBurstSample(clickedSample);
        if (clickedSample.jobType === 'merge-burst') this.navigateToMergeBurstSample(clickedSample);
        if (clickedSample.jobType === 'generate') this.navigateToGenerateSample(clickedSample);
      },
    });
  }

  private navigateToBurstSample(sample: SampleInfo): void {
    this.processingService.procBurstInfo.isSample = true;
    const inputDocumentShortPath = sample.input.data[0].replace('file:', '');
    this.router.navigate(
      [
        '/processingSampleBurst',
        'burstMenuSelected',
        Utilities.slash(inputDocumentShortPath),
        Utilities.slash(sample.configurationFilePath),
      ],
      { skipLocationChange: true },
    );
  }

  private navigateToMergeBurstSample(sample: SampleInfo): void {
    this.processingService.procBurstInfo.isSample = true;
    let filePaths = '';
    sample.input.data.forEach((fileToMerge: string) => {
      const filePath = Utilities.slash(fileToMerge.replace('file:', ''));
      filePaths = filePaths.length === 0 ? filePath : `${filePaths}#${filePath}`;
    });
    filePaths = `${filePaths}#burst-merged-file`;
    this.router.navigate(
      [
        '/processingSampleBurst',
        'mergeBurstMenuSelected',
        filePaths,
        Utilities.slash(sample.configurationFilePath),
      ],
      { skipLocationChange: true },
    );
  }

  private navigateToGenerateSample(sample: SampleInfo): void {
    this.processingService.procReportingMailMergeInfo.isSample = true;
    const inputDocumentShortPath = sample.input.data[0].replace('file:', '');
    this.processingService.procReportingMailMergeInfo.inputFileName =
      Utilities.basename(inputDocumentShortPath);
    this.router.navigate(
      [
        '/processingSampleGenerate',
        'burstMenuSelected',
        Utilities.slash(sample.configurationFilePath),
        Utilities.slash(inputDocumentShortPath),
      ],
      { skipLocationChange: true },
    );
  }

  // ==========================================================================
  //  Report selection & validation
  // ==========================================================================

  // The list holds no report parameters: they come with the selected report's details.
  private reportDetailsLoads = 0;

  private async loadSelectedReportDetails(report: CfgTmplFileInfo) {
    this.reportDetailsLoads++;
    try {
      await this.settingsService.loadReportDetails(report);
      this.paramRowsCsv = this.defaultParamRowsCsv(report);
      this.onParamRowsChange(this.paramRowsCsv);
    } finally {
      this.reportDetailsLoads--;
    }
  }

  // ==========================================================================
  //  Parameters that loop multiple rows: a CSV editor instead of the form
  // ==========================================================================

  /** The values of a report whose parameters loop multiple rows: a header of parameter ids, then one row per document. */
  paramRowsCsv = '';

  /** Why the rows cannot run yet ('' when they can): shown under the editor, and Generate stays off. */
  paramRowsProblem = '';

  /** How many documents the rows make. */
  paramRowsCount = 0;

  loopsMultipleRows(): boolean {
    return (
      this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport?.reportParametersType ===
      'loop-multiple-rows'
    );
  }

  /** The header (the parameters' ids) and one row of their default values. */
  private defaultParamRowsCsv(report: CfgTmplFileInfo): string {
    const parameters = report?.reportParameters ?? [];
    if (report?.reportParametersType !== 'loop-multiple-rows' || parameters.length === 0) return '';
    const header = parameters.map((p) => p.id).join(',');
    const row = parameters.map((p) => this.csvCell(p.defaultValue == null ? '' : String(p.defaultValue))).join(',');
    return `${header}\n${row}\n`;
  }

  private csvCell(value: string): string {
    return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }

  /** The rows as the server takes them: one object of parameter values per document, keyed by the header's ids. */
  paramRowsObjects(): Record<string, string>[] {
    const lines = this.parseCsv(this.paramRowsCsv).filter((cells) => cells.some((c) => c.trim() !== ''));
    if (lines.length < 2) return [];
    const header = lines[0].map((c) => c.trim());
    return lines.slice(1).map((cells) => {
      const row: Record<string, string> = {};
      header.forEach((id, i) => (row[id] = cells[i] ?? ''));
      return row;
    });
  }

  onParamRowsChange(text: string) {
    this.paramRowsCsv = text;
    const parameters =
      this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport?.reportParameters ?? [];
    const lines = this.parseCsv(text).filter((cells) => cells.some((c) => c.trim() !== ''));
    this.paramRowsCount = Math.max(lines.length - 1, 0);
    this.paramRowsProblem = this.paramRowsProblemOf(lines, parameters);
    this.armQualityAssuranceWithTheValues();
  }

  private paramRowsProblemOf(lines: string[][], parameters: ReportParameter[]): string {
    if (lines.length < 2) return 'Write the header line and at least one row, one row per document.';
    const header = lines[0].map((c) => c.trim());
    const ids = parameters.map((p) => p.id);
    const unknown = header.find((h) => !ids.includes(h));
    if (unknown !== undefined) return `Line 1: '${unknown}' is not a parameter of this report (${ids.join(', ')}).`;
    for (const parameter of parameters.filter((p) => p.required)) {
      const column = header.indexOf(parameter.id);
      if (column < 0) return `Line 1: the required '${parameter.id}' is missing.`;
      const empty = lines.findIndex((cells, i) => i > 0 && (cells[column] ?? '').trim() === '');
      if (empty > 0) return `Line ${empty + 1}: '${parameter.id}' is required.`;
    }
    return '';
  }

  /** The cells of each line; a quoted cell may hold commas, quotes ("") and line breaks. */
  private parseCsv(text: string): string[][] {
    const lines: string[][] = [];
    let cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') {
        cells.push(cell);
        cell = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        cells.push(cell);
        lines.push(cells);
        cells = [];
        cell = '';
      } else cell += c;
    }
    if (cell !== '' || cells.length > 0) {
      cells.push(cell);
      lines.push(cells);
    }
    return lines;
  }

  async onReportSelectionChange($event: any) {
    // Reset View Data state when report selection changes
    this.isViewDataLoading = false;
    this.showViewDataTabulator = false;
    this.viewDataResult = null;
    this.viewDataRowsResult = null;

    // Arm Quality Assurance for the selected report. onMailMergeClassicReportFileSelected does this
    // too, but only fires once an input FILE is picked — ds.scriptfile / ds.sqlquery / ds.jasper
    // reports have no file input at all (allowedInputFileTypes() === 'notused'), so for them it
    // never fires and QA stays unarmed: doRunTest would submit a generate job with no reportId,
    // which JobsController rejects with 400. QA belongs to the report, not to the file.
    if ($event?.filePath) {
      this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath =
        Utilities.slash($event.filePath);
      this.processingService.procQualityAssuranceInfo.prefilledConfigurationFilePath =
        this.processingService.procReportingMailMergeInfo.prefilledConfigurationFilePath;
      this.processingService.procQualityAssuranceInfo.whichAction =
        'csv-generate-reports';
      // its own values come with its details and its form (armQualityAssuranceWithTheValues), not the previous report's
      this.processingService.procQualityAssuranceInfo.params = undefined;
      this.processingService.procQualityAssuranceInfo.paramRows = undefined;

      // Reports that take no input file carry no file to test with — clear any file left behind by
      // a previously selected report, or QA would test that stale file against this report. The
      // report's name then becomes the only thing identifying the QA run, so carry it across.
      // Asked of $event, not of the bound model: ng-select's (change) and [(ngModel)] write order is
      // not guaranteed, and $event IS the newly selected report.
      if (!this.reportsService.requiresInputFile($event)) {
        this.processingService.procQualityAssuranceInfo.inputFile = null;
        this.processingService.procQualityAssuranceInfo.inputFileName = '';
        this.processingService.procQualityAssuranceInfo.reportName =
          $event.templateName ?? '';
      } else {
        this.processingService.procQualityAssuranceInfo.reportName = '';
      }
    }

    // Lazy load DSL details for the selected report (including JasperReports .jrxml parameters)
    if ($event && (
      $event.type === 'config-reports' ||
      $event.type === 'config-samples' ||
      $event.type === 'config-jasper-reports' ||
      $event.type === 'config-jasper-legacy-reports'
    )) {
      await this.loadSelectedReportDetails($event);
    }
  }

  allowedInputFileTypes(): string {
    return this.reportsService.allowedInputFileTypes(
      this.processingService.procReportingMailMergeInfo?.selectedMailMergeClassicReport,
    );
  }

  /**
   * What the Generate-Reports QA reminder is talking about: the input file when the selected report
   * takes one, otherwise the report itself — ds.scriptfile / ds.sqlquery / ds.jasper reports have no
   * input file at all, and QA on them tests the report's own tokens.
   */
  qaReminderSubject(): string {
    const info = this.processingService.procReportingMailMergeInfo;
    if (!this.requiresInputFile())
      return info.selectedMailMergeClassicReport?.templateName ?? '';
    return info.isSample ? info.prefilledInputFilePath : info.inputFileName;
  }

  /**
   * True when Quality Assurance is testing a REPORT rather than an input file — the report was
   * armed from Generate Reports and takes no input file, so there is no PDF/Excel to name or pick.
   * The QA tab then labels its field "Report" and shows the report's name read-only.
   */
  qaIsReportOnly(): boolean {
    const qa = this.processingService.procQualityAssuranceInfo;
    return (
      qa.whichAction === 'csv-generate-reports' &&
      !!qa.reportName &&
      !qa.inputFileName
    );
  }

  // ==========================================================================
  //  Button-disabled guards
  // ==========================================================================

  requiresInputFile(): boolean {
    return this.reportsService.requiresInputFile(
      this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport,
    );
  }

  requiresParameters(): boolean {
    return this.reportsService.requiresParameters(
      this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport,
    );
  }

  shouldBeDisabledGenerateReportsButton(): boolean {
    const selectedReport =
      this.processingService.procReportingMailMergeInfo
        .selectedMailMergeClassicReport;

    if (!selectedReport) return true;

    // Its parameters come with its details: a click before they are here runs it without them.
    if (this.reportDetailsLoads > 0) return true;

    const requiresInput = this.requiresInputFile();

    let shouldBeDisabled = true;

    if (requiresInput) {
      shouldBeDisabled =
        !this.processingService.procReportingMailMergeInfo.inputFileName &&
        !this.processingService.procReportingMailMergeInfo.prefilledInputFilePath;
    } else {
      // no input file required
      if (this.loopsMultipleRows()) {
        // the values are the CSV rows -> disable until they can run
        shouldBeDisabled = !!this.paramRowsProblem;
      } else if (
        selectedReport.reportParameters &&
        selectedReport.reportParameters.length > 0
      ) {
        // requires parameters -> disable if params invalid
        shouldBeDisabled = !this.reportParamsValid;
      } else {
        // no input required and no parameters -> enable button
        shouldBeDisabled = false;
      }
    }

    shouldBeDisabled =
      shouldBeDisabled ||
      this.executionStatsService.jobStats.numberOfActiveJobs > 0;

    return shouldBeDisabled;
  }

  shouldBeDisabledViewDataButton(): boolean {
    const selectedReport =
      this.processingService.procReportingMailMergeInfo
        .selectedMailMergeClassicReport;
    // disable until a report is selected
    if (!selectedReport) return true;

    // a report whose parameters loop multiple rows: disable while the rows cannot run
    if (this.loopsMultipleRows()) return !!this.paramRowsProblem;

    // if the selected report requires parameters, disable when params are invalid
    if (this.requiresParameters()) {
      return !this.reportParamsValid;
    }

    // selected report has no parameters -> enable View Data
    return false;
  }

  // ==========================================================================
  //  View Data preview
  // ==========================================================================

  private convertParamValue(type: string, value: any): any {
    return this.reportsService.convertParamValue(type, value);
  }

  async doViewData() {
    if (this.blockedByDirtyLogs()) return;
    if (this.loopsMultipleRows()) return this.doViewDataForRows();

    const dialogQuestion = `Execute the SQL query associated with this report?`;

    this.confirmService.askConfirmation({
      message: dialogQuestion,
      confirmAction: async () => {
        // Build params from report parameters form (as string key-value pairs for Mode 2)
        const paramsObject =
          this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport.reportParameters.reduce(
            (acc, param) => {
              const value = this.convertParamValue(
                param.type,
                this.reportParamsValues[param.id],
              );
              if (value !== null && value !== undefined) {
                acc[param.id] = String(value);
              }
              return acc;
            },
            {} as { [key: string]: string },
          );

        // Mode 2: unmount and remount rb-tabulator to trigger a fresh self-fetch
        this.isViewDataLoading = true;
        this.viewDataResult = null;
        this.viewDataTabulatorTable = null;
        this.viewDataHasActiveFilters = false;
        this.viewDataParams = paramsObject;
        this.showViewDataTabulator = false;
        this.changeDetectorRef.detectChanges();
        // Re-mount after a tick so the component is freshly created
        setTimeout(() => {
          this.showViewDataTabulator = true;
          this.changeDetectorRef.detectChanges();
        }, 0);
      },
    });
  }

  /** The rows a report that loops multiple rows made of the typed rows of values (View Data), shown as they came. */
  viewDataRowsResult: { data: any[]; reportColumnNames: string[] } | null = null;

  private doViewDataForRows() {
    const rows = this.paramRowsObjects();
    this.confirmService.askConfirmation({
      message: `Run the report's data script for ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} of values? Nothing is generated.`,
      confirmAction: async () => {
        const report = this.processingService.procReportingMailMergeInfo.selectedMailMergeClassicReport;
        this.isViewDataLoading = true;
        this.viewDataResult = null;
        this.viewDataRowsResult = null;
        this.viewDataTabulatorTable = null;
        this.viewDataHasActiveFilters = false;
        this.showViewDataTabulator = false;
        this.changeDetectorRef.detectChanges();
        try {
          const result = await this.reportsService.fetchReportDataForRows(report.folderName, rows);
          const columns = result?.reportColumnNames || [];
          this.viewDataRowsResult = { data: result?.data || [], reportColumnNames: columns };
          this.viewDataResult = {
            executionTimeMs: result?.executionTimeMs || 0,
            totalRows: result?.totalRows || result?.data?.length || 0,
          };
          this.showViewDataTabulator = true;
          if (columns.length === 1 && columns[0] === 'ERROR_MESSAGE')
            this.messagesService.showError(`Error running the data script: ${result.data?.[0]?.ERROR_MESSAGE}`);
          else this.messagesService.showSuccess('Data script executed successfully');
        } catch (error) {
          this.messagesService.showError(`Error running the data script: ${error?.message || error}`);
        } finally {
          this.isViewDataLoading = false;
          this.changeDetectorRef.detectChanges();
        }
      },
    });
  }

  onViewDataFetched(event: any) {
    this.isViewDataLoading = false;
    const detail = event.detail || event;
    this.viewDataResult = {
      executionTimeMs: detail.executionTimeMs || 0,
      totalRows: detail.totalRows || detail.data?.length || 0,
    };
    this.messagesService.showSuccess('SQL query executed successfully');
    this.changeDetectorRef.detectChanges();
  }

  onViewDataError(event: any) {
    this.isViewDataLoading = false;
    const detail = event.detail || event;
    this.messagesService.showError(`Error executing query: ${detail.message || 'Unknown error'}`);
  }

  // ==========================================================================
  //  State reset
  // ==========================================================================

  @ViewChild(AiManagerComponent) private aiManagerInstance!: AiManagerComponent;

  async askAiForHelp(outputTypeCode: string) {

    if (outputTypeCode === 'cms.webportal') {
      const launchConfig: AiManagerLaunchConfig = {
        initialActiveTabKey: 'PROMPTS',
        initialSelectedCategory: 'Web Portal / CMS (WordPress)',
      };

      if (this.aiManagerInstance) {
        this.aiManagerInstance.launchWithConfiguration(launchConfig);
      }
    }
  }
}
