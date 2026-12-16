import { Injectable } from '@angular/core';
import { CfgTmplFileInfo } from './configuration-repository.service';

@Injectable({
  providedIn: 'root',
})
export class ProcessingService {
  procBurstInfo = {
    inputFile: null,
    inputFileName: '',
    prefilledInputFilePath: '',
    prefilledConfigurationFilePath: '',
    isSample: false,
  };

  procReportingMailMergeInfo = {
    inputFile: null,
    inputFileName: '',
    prefilledInputFilePath: '',
    prefilledConfigurationFilePath: '',
    isSample: false,
    selectedMailMergeClassicReport: null as CfgTmplFileInfo,
  };

  procMergeBurstInfo = {
    inputFiles: [],
    inputFilesNames: [],
    shouldBurstResultedMergedFile: false,
    mergedFileName: 'merged.pdf',
    selectedFile: null,
  };

  procQualityAssuranceInfo = {
    inputFile: null,
    inputFileName: '',
    // Set when QA is armed from a report that takes NO input file (ds.scriptfile / ds.sqlquery /
    // ds.jasper). It is then the only thing identifying what is being tested, since there is no
    // file name to show — the QA tab labels itself off this.
    reportName: '',
    prefilledInputFilePath: '',
    prefilledConfigurationFilePath: '',
    whichAction: 'burst',
    // The values in Generate Reports for the report being tested, sent with the test job as Generate sends them: the
    // form's (params) or, when its parameters loop multiple rows, the CSV rows (paramRows). Kept current as they are
    // typed, because the Quality Assurance screen has no form or rows of its own: QA tests the documents Generate would make.
    params: undefined as Record<string, string> | undefined,
    paramRows: undefined as Record<string, string>[] | undefined,
    mode: 'ta',
    listOfTokens: '',
    numberOfRandomTokens: '2',
    testEmailServerStatus: 'stopped',
    testEmailServerUrl: '',
  };
}
