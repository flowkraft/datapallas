package com.flowkraft.contracts.cli

import org.springframework.aop.framework.Advised
import org.springframework.aop.support.AopUtils

import com.flowkraft.jobs.services.JobExecutionService
import com.flowkraft.jobs.services.JobStore

/**
 * Stands in for {@link JobExecutionService}, what executes the CLI arguments the server builds: it records each
 * argument list and runs nothing. The server's own code builds the arguments; only their execution is replaced.
 */
final class CapturedExecution extends JobExecutionService {

	final List<List<String>> captured = []

	/**
	 * Runs {@code action} with this stand-in in the {@code jobExecutionService} field of {@code bean} (the object
	 * behind a Spring proxy, so the call goes to the real code with no proxy in between), puts the real one back, and
	 * gives what was captured.
	 */
	static List<List<String>> during(Object bean, Closure<?> action) {
		Object target = targetOf(bean)
		Object real = target.@jobExecutionService
		CapturedExecution execution = new CapturedExecution()
		target.@jobExecutionService = execution
		try {
			action.call(target)
		} finally {
			target.@jobExecutionService = real
		}
		execution.captured
	}

	/** The object a Spring bean proxies, or the bean itself. */
	static Object targetOf(Object bean) {
		AopUtils.isAopProxy(bean) ? ((Advised) bean).targetSource.target : bean
	}

	@Override
	void executeAsync(String[] args) {
		captured << args.toList()
	}

	@Override
	void executeAsync(String[] args, Runnable onComplete) {
		captured << args.toList()
	}

	@Override
	void executeSync(String[] args) {
		captured << args.toList()
	}

	@Override
	void executeTracked(String[] args, String jobId, JobStore jobStore) {
		captured << args.toList()
	}

	@Override
	void executeTracked(String[] args, String jobId, JobStore jobStore, Runnable onComplete) {
		captured << args.toList()
	}
}
