package com.flowkraft.websocket;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import com.flowkraft.common.Constants;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfiguration implements WebSocketMessageBrokerConfigurer {

	@Override
	public void configureMessageBroker(MessageBrokerRegistry config) {
		config.enableSimpleBroker(Constants.WS_TOPIC_EXECUTION_STATS, Constants.WS_TOPIC_TAILER);

		config.setApplicationDestinationPrefixes("/api");
	}

	@Override
	public void registerStompEndpoints(StompEndpointRegistry registry) {
		// Who may connect is the HTTP chain's answer for /api/ws; who may hear what is
		// WebSocketSecurityConfig's, on SUBSCRIBE.
		registry.addEndpoint(Constants.WS_ENDPOINT)
			.setAllowedOriginPatterns(Constants.ALLOWED_ORIGIN_PATTERNS.toArray(new String[0]))
			.withSockJS();
	}

}
