package com.flowkraft.queries;

import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Runs what an author wrote for a widget, a Groovy script or "Your own HTML", off the HTTP thread, so one that is slow or loops
 * releases the request instead of pinning a Tomcat worker until it finishes.
 *
 * <p>This bounds the <em>request</em>, not the work: it does not have to honour the interrupt, so a tight loop keeps burning its own
 * thread after we give up on it. That is deliberate: it is authored by a trusted user of this installation, and the containment that
 * actually matters is the installation itself, not a timer.
 */
@Component
public class WidgetTimer {

	private final int seconds;

	private final ExecutorService executor = Executors.newCachedThreadPool(work -> {
		Thread thread = new Thread(work, "widget-code");
		thread.setDaemon(true);
		return thread;
	});

	/** The widgets' timeout unless the older key of the scripts says otherwise; 0 switches it off. */
	public WidgetTimer(@Value("${DataPallas.scripts.timeout-seconds:${DataPallas.widgets.timeout-seconds}}") int seconds) {
		this.seconds = seconds;
	}

	/** @param what the subject of the sentence said when the time is over: {@code Script did not finish within 60 seconds} */
	public <T> T run(String what, Callable<T> work) throws Exception {
		Future<T> future = executor.submit(work);
		try {
			return seconds > 0 ? future.get(seconds, TimeUnit.SECONDS) : future.get();
		} catch (TimeoutException e) {
			future.cancel(true);
			throw new IllegalStateException(what + " did not finish within " + seconds + " seconds");
		} catch (ExecutionException e) {
			if (e.getCause() instanceof Exception cause)
				throw cause;
			throw new IllegalStateException(e.getCause());
		}
	}
}
