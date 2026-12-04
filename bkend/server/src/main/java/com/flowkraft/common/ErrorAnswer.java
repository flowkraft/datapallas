package com.flowkraft.common;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;

/**
 * The REST API's error shape: the HTTP status, and the body {@code {error, message}}: {@code error} the status's
 * reason phrase ("Bad Request"), {@code message} what went wrong, in words a person can act on.
 */
public final class ErrorAnswer {

	private ErrorAnswer() {
	}

	/** The answer for this status, saying what went wrong; without a message, the message is the reason phrase. */
	public static ResponseEntity<Map<String, Object>> of(HttpStatusCode status, @Nullable String message) {
		HttpStatus known = HttpStatus.resolve(status.value());
		String reason = known != null ? known.getReasonPhrase() : String.valueOf(status.value());
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("error", reason);
		body.put("message", message != null ? message : reason);
		return ResponseEntity.status(status).body(body);
	}
}
