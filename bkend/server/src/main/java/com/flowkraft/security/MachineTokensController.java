package com.flowkraft.security;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.ErrorAnswer;
import com.flowkraft.security.MachineTokens.MachineToken;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * The machine tokens ({@link MachineTokens}), for an administrator: issue one for a caller, list them, revoke one. The
 * CLI's {@code system token} commands call these.
 */
@RestController
@RequestMapping(value = "/api/iam/tokens", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = ApiAreas.USERS_AND_GROUPS)
public class MachineTokensController {

	private final MachineTokens tokens;

	public MachineTokensController(MachineTokens tokens) {
		this.tokens = tokens;
	}

	/** What a caller's token is issued with: its name and the one role it needs. */
	public record MachineTokenRequest(String name, String role) {
	}

	@Operation(summary = "The machine tokens: name, role, created, last used; never the token itself")
	@GetMapping
	public List<MachineToken> listTokens() {
		return tokens.list();
	}

	@Operation(summary = "Issues a machine token with one role; the answer is the only time the token is shown")
	@PostMapping
	public ResponseEntity<?> issueToken(@RequestBody MachineTokenRequest request) {
		try {
			return ResponseEntity.status(HttpStatus.CREATED).body(tokens.issue(request.name(), request.role()));
		} catch (MachineTokens.NameTakenException e) {
			return ErrorAnswer.of(HttpStatus.CONFLICT, e.getMessage());
		} catch (IllegalArgumentException e) {
			return ErrorAnswer.of(HttpStatus.BAD_REQUEST, e.getMessage());
		}
	}

	@Operation(summary = "Revokes a machine token: its caller is refused from its next request")
	@DeleteMapping("/{name}")
	public ResponseEntity<?> revokeToken(@PathVariable String name) {
		return tokens.revoke(name) ? ResponseEntity.noContent().build()
				: ErrorAnswer.of(HttpStatus.NOT_FOUND, "No live token is named '" + name + "'");
	}
}
