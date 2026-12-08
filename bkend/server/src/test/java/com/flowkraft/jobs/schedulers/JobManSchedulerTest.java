package com.flowkraft.jobs.schedulers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.messaging.simp.SimpMessageSendingOperations;
import org.springframework.test.util.ReflectionTestUtils;

import com.flowkraft.common.Constants;
import com.flowkraft.jobs.models.WebSocketJobsExecutionStatsInfo;
import com.flowkraft.jobs.services.JobsService;
import com.flowkraft.jobs.services.LogsService;

public class JobManSchedulerTest {

	@Test
	void aLogsPushCountsOnlyTheClearsFinishedBeforeItMeasuredTheFiles() throws Exception {
		JobManScheduler scheduler = new JobManScheduler(mock(ConfigurableApplicationContext.class));
		JobsService jobsService = mock(JobsService.class);
		when(jobsService.fetchStats()).thenReturn(Stream.empty());
		LogsService logsService = mock(LogsService.class);
		AtomicLong logFilesEmptied = new AtomicLong(7);
		when(logsService.logFilesEmptied()).thenAnswer(call -> logFilesEmptied.get());
		// A clear of the three log files lands while the push measures them.
		when(logsService.ls()).thenAnswer(call -> {
			logFilesEmptied.addAndGet(3);
			return Stream.empty();
		});
		SimpMessageSendingOperations messagingTemplate = mock(SimpMessageSendingOperations.class);
		ReflectionTestUtils.setField(scheduler, "jobsService", jobsService);
		ReflectionTestUtils.setField(scheduler, "logsService", logsService);
		ReflectionTestUtils.setField(scheduler, "messagingTemplate", messagingTemplate);

		scheduler.publishExecutionStatsDetailsToWebSocket();

		ArgumentCaptor<Object> sent = ArgumentCaptor.forClass(Object.class);
		verify(messagingTemplate, times(2)).convertAndSend(eq(Constants.WS_TOPIC_EXECUTION_STATS), sent.capture());
		WebSocketJobsExecutionStatsInfo logsPush = (WebSocketJobsExecutionStatsInfo) sent.getAllValues().get(1);
		assertThat(logsPush.getEventType()).isEqualTo("stats.logs");
		// The sizes may predate that clear, so the push must not count it.
		assertThat(logsPush.getLogFilesEmptied()).isEqualTo(7);
	}
}
