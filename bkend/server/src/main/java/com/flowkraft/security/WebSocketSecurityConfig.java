package com.flowkraft.security;

import java.security.Principal;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import com.flowkraft.common.Constants;
import com.flowkraft.iam.Role;

/**
 * Who may listen on which WebSocket topic.
 *
 * <p>Who may connect at all is decided once, by the HTTP chain: the SockJS handshake on {@code /api/ws}
 * is an ordinary request that needs a signed-in caller - a session cookie, or the installation key
 * ({@code X-API-Key}, or {@code ?access_token} on that endpoint, see ApiKeyAuthenticationFilter). The
 * caller it authenticated is the WebSocket session's user.
 *
 * <p>What a connected caller may hear is decided here, on SUBSCRIBE, per topic: both topics carry
 * Processing information (the jobs that run, the log lines being tailed), so both need the role that
 * may read logs, {@link Role#JOB_OPERATOR} (held by every stronger role too). Any other destination is
 * refused. A refused SUBSCRIBE ends the connection with an ERROR frame.
 */
@Configuration
@Order(Ordered.HIGHEST_PRECEDENCE + 99)
public class WebSocketSecurityConfig implements WebSocketMessageBrokerConfigurer {

	@Value("${DataPallas.security.enabled:true}")
	private boolean securityEnabled;

	@Override
	public void configureClientInboundChannel(ChannelRegistration registration) {
		registration.interceptors(new SubscribeCheck(securityEnabled));
	}

	/** The role each topic needs. */
	static final Map<String, Role> TOPIC_ROLES = Map.of(
			Constants.WS_TOPIC_EXECUTION_STATS, Role.JOB_OPERATOR,
			Constants.WS_TOPIC_TAILER, Role.JOB_OPERATOR);

	static final class SubscribeCheck implements ChannelInterceptor {

		private final boolean securityEnabled;

		SubscribeCheck(boolean securityEnabled) {
			this.securityEnabled = securityEnabled;
		}

		@Override
		public Message<?> preSend(Message<?> message, MessageChannel channel) {
			StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
			if (!securityEnabled || accessor == null || !StompCommand.SUBSCRIBE.equals(accessor.getCommand()))
				return message;

			Role needed = TOPIC_ROLES.get(accessor.getDestination());
			if (needed == null || !holds(accessor.getUser(), needed))
				throw new AccessDeniedException("Not allowed to subscribe to " + accessor.getDestination());
			return message;
		}

		private static boolean holds(Principal user, Role role) {
			return user instanceof Authentication authentication && authentication.isAuthenticated()
					&& authentication.getAuthorities().stream()
							.anyMatch(granted -> role.authority().equals(granted.getAuthority()));
		}
	}
}
