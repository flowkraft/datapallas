package com.flowkraft.contracts.cli

import java.nio.file.Files
import java.nio.file.Path

import com.flowkraft.connections.GenericSeedExecutor
import com.flowkraft.contracts.common.StartedServerSpec
import com.flowkraft.jobs.controllers.JobsController
import com.flowkraft.jobs.models.JobRecord
import com.flowkraft.jobs.schedulers.PollScheduler
import com.flowkraft.jobs.services.JobStore
import com.flowkraft.jobs.services.JobsService
import com.flowkraft.license.LicenseService
import com.flowkraft.starterpacks.services.StarterPacksManagementService

/**
 * The CLI arguments the server builds where it runs the engine through the CLI, captured from the started server's
 * own beans with what executes them replaced ({@link CapturedExecution}), each parsed by the real picocli tree
 * ({@link CliTree#commandOf}). A server that builds an option the CLI no longer has fails here, not in a job.
 */
class ServerArgumentsSpec extends StartedServerSpec {

	static final String SAMPLE_PDF = 'samples/burst/Payslips-Distinct-Sheets.pdf'

	def "POST /api/jobs #request builds a command line the CLI parses as #command"() {
		given: "the jobs controller of the started server"
		JobsController jobs = server.getBean(JobsController)

		when: "it builds the arguments for the request"
		List<List<String>> built = CapturedExecution.during(jobs) { JobsController controller ->
			controller.submitJob(request)
		}

		then: "one command line, which the real picocli tree parses as that command"
		built.size() == 1
		CliTree.commandOf(built[0]) == command

		where:
		request                                                                           || command
		[type: 'burst', inputFile: SAMPLE_PDF]                                            || 'job burst'
		[type: 'burst', inputFile: SAMPLE_PDF, reportId: 'burst']                         || 'job burst'
		[type: 'burst', inputFile: SAMPLE_PDF, reportId: 'burst', testAll: true]          || 'job burst'
		[type: 'burst', inputFile: SAMPLE_PDF, reportId: 'burst', testList: 'a,b']        || 'job burst'
		[type: 'burst', inputFile: SAMPLE_PDF, reportId: 'burst', testRandom: 2]          || 'job burst'
		[type: 'generate', reportId: 'burst']                                             || 'job generate'
		[type: 'generate', reportId: 'burst', input: 'samples/data.csv',
				params: [from: '2024-01-01', city: 'Lyon']]                               || 'job generate'
		[type: 'generate', reportId: 'burst', testAll: true]                              || 'job generate'
		[type: 'generate', reportId: 'burst', testList: 'a,b']                            || 'job generate'
		[type: 'generate', reportId: 'burst', testRandom: 2]                              || 'job generate'
		[type: 'merge', listFile: 'temp/to-merge.txt']                                    || 'job merge'
		[type: 'merge', listFile: 'temp/to-merge.txt', outputName: 'all.pdf', burst: true] || 'job merge'
		[type: 'merge', listFile: 'temp/to-merge.txt', burst: true, reportId: 'burst']    || 'job merge'
	}

	def "resuming a paused job #how builds a command line the CLI parses as job resume"() {
		given: "the jobs controller of the started server, and a paused job it tracks"
		JobsController jobs = server.getBean(JobsController)
		JobRecord paused = server.getBean(JobStore).create('burst', [:], 'payslips')
		paused.activeJobFilePath = 'temp/payslips.progress'

		when: "it builds the arguments for the resume"
		List<List<String>> built = CapturedExecution.during(jobs) { JobsController controller ->
			resume(controller, paused.id)
		}

		then:
		built.size() == 1
		CliTree.commandOf(built[0]) == 'job resume'

		where:
		how                     | resume
		'by its id (PATCH)'     | { JobsController controller, String id -> controller.patchJob(id, [action: 'resume']) }
		'from its file (POST)'  | { JobsController controller, String id ->
			controller.resumeFromDisk([jobFilePath: 'temp/payslips.progress'])
		}
	}

	def "running a seed script on a connection builds a command line the CLI parses as connection run-seed"() {
		given: "the seed executor of the started server"
		GenericSeedExecutor seeds = server.getBean(GenericSeedExecutor)

		when: "it builds the arguments for a script with parameters"
		List<List<String>> built = CapturedExecution.during(seeds) { GenericSeedExecutor executor ->
			executor.execute('rbt-sample-northwind-sqlite-4f2', 'println "seeded"', [rows: 10])
		}

		then:
		built.size() == 1
		CliTree.commandOf(built[0]) == 'connection run-seed'
	}

	def "the licence's #action builds a command line the CLI parses as system license #action"() {
		given: "the licence service of the started server"
		LicenseService licence = server.getBean(LicenseService)

		when:
		List<List<String>> built = CapturedExecution.during(licence) { LicenseService service ->
			call(service)
		}

		then:
		built.size() == 1
		CliTree.commandOf(built[0]) == "system license $action"

		where:
		action       | call
		'activate'   | { LicenseService service -> service.activateLicense() }
		'deactivate' | { LicenseService service -> service.deActivateLicense() }
		'check'      | { LicenseService service -> service.checkLicense() }
	}

	def "a file dropped in the polling folder builds a command line the CLI parses as job burst"() {
		given: "a poller on a folder of its own (the server's own polls the folder POLLING_PATH names), with a PDF in it"
		Path folder = Files.createTempDirectory('contracts-polling')
		Files.writeString(folder.resolve('payslips.pdf'), 'not read: the burst is never run')
		JobsService jobsService = server.getBean(JobsService)
		PollScheduler poller = new PollScheduler()
		poller.@pollingPath = folder.toString()
		poller.@jobsService = jobsService
		poller.init()

		when: "it polls twice: the first time puts the file in its wait queue, the second starts the burst"
		List<List<String>> built = CapturedExecution.during(poller) { PollScheduler scheduler ->
			scheduler.poll()
			scheduler.poll()
		}

		then:
		built.size() == 1
		CliTree.commandOf(built[0]) == 'job burst'

		cleanup: "the jobs state the poller set is the shared server's"
		jobsService.state.numberOfActiveJobs = 0
		folder.toFile().deleteDir()
	}

	def "the starter pack command '#command' builds a command line the CLI parses as system service"() {
		when: "the server turns the command into arguments, adding the system service prefix when it is missing"
		List<String> arguments = StarterPacksManagementService.cliArgumentsOf(command).toList()

		then:
		CliTree.commandOf(arguments) == 'system service'

		where:
		command << ['database start northwind postgres 5432', 'system service database stop northwind',
				'  app start flowkraft-ai-hub --build ']
	}
}
