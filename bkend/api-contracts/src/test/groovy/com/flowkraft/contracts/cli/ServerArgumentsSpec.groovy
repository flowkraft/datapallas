package com.flowkraft.contracts.cli

import java.nio.file.Files
import java.nio.file.Path

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity

import com.fasterxml.jackson.databind.ObjectMapper
import com.flowkraft.connections.GenericSeedExecutor
import com.flowkraft.contracts.common.StartedServerSpec
import com.flowkraft.jobs.controllers.JobsController
import com.flowkraft.jobs.models.JobActionRequest
import com.flowkraft.jobs.models.JobRecord
import com.flowkraft.jobs.models.JobRequest
import com.flowkraft.jobs.models.JobResumeRequest
import com.flowkraft.jobs.schedulers.PollScheduler
import com.flowkraft.jobs.services.JobStore
import com.flowkraft.jobs.services.JobsService
import com.flowkraft.license.LicenseService
import com.flowkraft.starterpacks.services.StarterPacksManagementService
import com.flowkraft.system.controllers.SystemController
import com.flowkraft.system.dtos.FeatureRequestDto

/**
 * The CLI arguments the server builds where it runs the engine through the CLI, captured from the started server's
 * own beans with what executes them replaced ({@link CapturedExecution}), each parsed by the real picocli tree
 * ({@link CliTree#commandOf}). A server that builds an option the CLI no longer has fails here, not in a job.
 */
class ServerArgumentsSpec extends StartedServerSpec {

	static final String SAMPLE_PDF = 'samples/burst/Payslips-Distinct-Sheets.pdf'

	def "POST /api/jobs #request builds a command line the CLI parses as #command"() {
		given: "the jobs controller of the started server, and the request as its JSON mapper reads it"
		JobsController jobs = server.getBean(JobsController)
		JobRequest body = server.getBean(ObjectMapper).convertValue(request, JobRequest)

		when: "it builds the arguments for the request"
		List<List<String>> built = CapturedExecution.during(jobs) { JobsController controller ->
			controller.submitJob(body)
		}

		then: "one command line, which the real picocli tree parses as that command"
		built.size() == 1
		CliTree.commandOf(built[0]) == command

		cleanup: "the list of files a merge writes for the engine, which deletes it once it has run"
		built?.findAll { List<String> line -> line[1] == 'merge' }?.each { List<String> line -> new File(line[2]).delete() }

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
		[type: 'merge', files: [SAMPLE_PDF, SAMPLE_PDF]]                                  || 'job merge'
		[type: 'merge', files: [SAMPLE_PDF], outputName: 'all.pdf', burst: true]          || 'job merge'
		[type: 'merge', files: [SAMPLE_PDF], burst: true, reportId: 'burst']              || 'job merge'
	}

	def "resuming a paused job #how builds a command line the CLI parses as job resume"() {
		given: "the jobs controller of the started server, and a paused job it tracks"
		JobsController jobs = server.getBean(JobsController)
		JobRecord paused = server.getBean(JobStore).create('burst', [:], 'payslips')
		server.getBean(JobStore).updateStatus(paused.id, 'paused')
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
		'by its id (PATCH)'     | { JobsController controller, String id ->
			controller.patchJob(id, new JobActionRequest('resume'))
		}
		'from its file (POST)'  | { JobsController controller, String id ->
			controller.resumeFromDisk(new JobResumeRequest('temp/payslips.progress', null))
		}
	}

	def "resuming a job from its file answers a job of its own, which GET /api/jobs/{jobId} follows"() {
		given:
		JobsController jobs = server.getBean(JobsController)
		ResponseEntity<Map<String, Object>> answer = null

		when:
		CapturedExecution.during(jobs) { JobsController controller ->
			answer = controller.resumeFromDisk(new JobResumeRequest('temp/payslips.progress', null))
		}

		then: "202 Accepted, its Location, and a job the server tracks"
		answer.statusCode == HttpStatus.ACCEPTED
		answer.headers.getFirst('Location') == "/api/jobs/${answer.body.jobId}"
		server.getBean(JobStore).find(answer.body.jobId as String).get().type == 'resume'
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
		poller.@jobStore = server.getBean(JobStore)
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

	def "a feature request builds a command line the CLI parses as system feature-request"() {
		given: "the system controller of the started server"
		SystemController system = server.getBean(SystemController)

		when: "it runs the request"
		List<List<String>> built = CapturedExecution.during(system) { SystemController controller ->
			controller.featureRequest(new FeatureRequestDto('A subject', 'A message')).block()
		}

		then:
		built.size() == 1
		CliTree.commandOf(built[0]) == 'system feature-request'

		cleanup: "the job file the controller wrote for the command"
		built?.each { List<String> line -> new File(line.last()).delete() }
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
