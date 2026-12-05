// Job datapallas/dp-ci-dev-junit: the Java unit tests, dp-ci.sh junit, for one module and test pattern (both empty = everything).
// The work is the plain script named below, run on the host over SSH exactly as it is run by hand; this file only starts it and
// shows its log and reports. The run is a detached container owned by the Docker daemon, so closing the browser or restarting
// Jenkins never stops it.
// Its full description (what, when, order, needs, time, examples, log) is in asbl/ci/jenkins/seed.groovy, which makes the job;
// the guide is asbl/ci/jenkins/jenkins.md, section dp-ci-dev-junit.
pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    timeout(time: 30, unit: 'HOURS')
  }

  environment {
    DP_HOST = 'root@172.19.0.1'
    DP_REPO = '/var/kraft-internalsystems/projects/all-repos/src/products/reportburster'
    // space-separated paths (globs allowed), relative to DP_REPO, pulled into ./reports by the Reports stage; see jenkins.md, "Reports"
    REPORT_PATHS = 'bkend/*/target/surefire-reports'
  }

  stages {
    stage('Run on the host') {
      steps {
        // a red run is recorded here, not thrown, so that the Reports stage below still runs and shows its reports
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
        sh '''#!/bin/bash
set -o pipefail
q() { printf '%q' "$1"; }
ssh -o BatchMode=yes "$DP_HOST" "cd $(q "$DP_REPO") && JUNIT_MODULE=$(q "$JUNIT_MODULE") JUNIT_TEST=$(q "$JUNIT_TEST") bash asbl/ci/jenkins/follow-ci.sh run bash asbl/ci/dp-ci.sh junit"
'''
        }
      }
    }
    stage('Reports') {
      steps {
        // Pulls the run's reports from the host into ./reports. Never fails the build (reports are shown, not enforced).
        sh '''#!/bin/bash
rm -rf reports; mkdir -p reports
q() { printf '%q' "$1"; }
ssh -o BatchMode=yes "$DP_HOST" "cd $(q "$DP_REPO") && set -f && bash asbl/ci/jenkins/pull-reports.sh $REPORT_PATHS" | tar xzf - -C reports || echo "Reports: nothing pulled"
'''
        // JUnit (J9): Surefire's XML of every module = the test counts, the failed tests and the trend graph on the build page.
        // skipMarkingBuildUnstable: the report is shown, it never changes the result (the run's own result stands).
        junit testResults: 'reports/bkend/*/target/surefire-reports/TEST-*.xml', allowEmptyResults: true, skipMarkingBuildUnstable: true
        // The JaCoCo pages this run writes (bkend/*/target/site/jacoco) and the Error Prone warnings of the compile are shown by
        // Argus, DataPallas's quality page (bash asbl/ci/dp-ci.sh quality, argus/README.md), not here.
      }
    }
  }
}
