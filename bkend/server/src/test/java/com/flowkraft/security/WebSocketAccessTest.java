package com.flowkraft.security;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.flowkraft.common.Constants;

/**
 * The WebSocket's two checks: what a connected caller may subscribe to, and where the installation key
 * may ride in a query string.
 */
class WebSocketAccessTest {

	private static final String KEY = "the-installation-key";

	private final MessageChannel channel = mock(MessageChannel.class);

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void aViewerCannotSubscribeToTheLogTailer() {
		WebSocketSecurityConfig.SubscribeCheck check = new WebSocketSecurityConfig.SubscribeCheck(true);
		TestingAuthenticationToken viewer = new TestingAuthenticationToken("vera", null, "ROLE_DASHBOARD_VIEWER");

		assertThrows(AccessDeniedException.class, () -> check.preSend(subscribe(Constants.WS_TOPIC_TAILER, viewer), channel));
		assertThrows(AccessDeniedException.class,
				() -> check.preSend(subscribe(Constants.WS_TOPIC_EXECUTION_STATS, viewer), channel));
	}

	@Test
	void anOperatorSubscribesToBothTopics() {
		WebSocketSecurityConfig.SubscribeCheck check = new WebSocketSecurityConfig.SubscribeCheck(true);
		// A stronger role is granted with every weaker one, as the sign-in does.
		TestingAuthenticationToken admin = new TestingAuthenticationToken("ann", null, "ROLE_ADMIN",
				"ROLE_REPORT_AUTHOR", "ROLE_JOB_OPERATOR", "ROLE_DASHBOARD_VIEWER");
		for (String topic : List.of(Constants.WS_TOPIC_TAILER, Constants.WS_TOPIC_EXECUTION_STATS)) {
			Message<?> message = subscribe(topic, admin);
			assertSame(message, check.preSend(message, channel), topic);
		}
	}

	@Test
	void nobodyAndOtherDestinationsAreRefused() {
		WebSocketSecurityConfig.SubscribeCheck check = new WebSocketSecurityConfig.SubscribeCheck(true);
		TestingAuthenticationToken operator = new TestingAuthenticationToken("otto", null, "ROLE_JOB_OPERATOR");
		assertThrows(AccessDeniedException.class, () -> check.preSend(subscribe(Constants.WS_TOPIC_TAILER, null), channel));
		assertThrows(AccessDeniedException.class, () -> check.preSend(subscribe("/topic/other", operator), channel));
	}

	@Test
	void withSecuritySwitchedOffNothingIsChecked() {
		Message<?> message = subscribe(Constants.WS_TOPIC_TAILER, null);
		assertSame(message, new WebSocketSecurityConfig.SubscribeCheck(false).preSend(message, channel));
	}

	@Test
	void theKeyInTheQueryStringCountsOnTheWebSocketEndpointOnly() throws Exception {
		assertTrue(signsIn("/api/ws"));
		assertTrue(signsIn("/api/ws/info"));
		assertTrue(signsIn("/api/ws/123/abcdef/websocket"));

		assertFalse(signsIn("/api/wsx"), "not a path that merely starts like it");
		assertFalse(signsIn("/api/reports/ws/data"), "not a path that contains /ws");
		assertFalse(signsIn("/api/jobs/logs"));
		assertFalse(signsIn("/ws"));
	}

	/** Whether ?access_token=KEY signs the request in on this path. */
	private static boolean signsIn(String path) throws Exception {
		ApiKeyManager keys = mock(ApiKeyManager.class);
		when(keys.isValidApiKey(anyString())).thenAnswer(call -> KEY.equals(call.getArgument(0)));
		ApiKeyAuthenticationFilter filter = new ApiKeyAuthenticationFilter(keys, mock(MachineTokens.class));

		MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
		request.addParameter("access_token", KEY);
		SecurityContextHolder.clearContext();
		filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
		boolean signedIn = SecurityContextHolder.getContext().getAuthentication() != null;
		SecurityContextHolder.clearContext();
		return signedIn;
	}

	private static Message<?> subscribe(String destination, TestingAuthenticationToken user) {
		StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
		accessor.setDestination(destination);
		accessor.setSubscriptionId("sub-0");
		accessor.setSessionId("s-0");
		if (user != null)
			accessor.setUser(user);
		accessor.setLeaveMutable(true);
		return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
	}
}
