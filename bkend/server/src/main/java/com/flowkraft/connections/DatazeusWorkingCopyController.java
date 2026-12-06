package com.flowkraft.connections;

import java.io.FileNotFoundException;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.flowkraft.common.ApiAreas;
import com.flowkraft.iam.limits.LimitsService;
import com.flowkraft.queries.services.DatazeusSessions;
import com.flowkraft.security.MachineTokens;
import com.sourcekraft.documentburster.common.db.DatazeusDatasets;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import reactor.core.publisher.Mono;

/**
 * A DataZeus dataset's working copy (DatazeusDatasets, DatazeusSessions), for Mnemosyne's database bar: whether there
 * is one and whether an update brought other shipped data since it was made, and the reset that puts the dataset back
 * as it shipped. Both answer {@code {workingCopy, shippedChanged}}. A connection that is not a DataZeus dataset, or a
 * server that keeps no working copies, answers 404.
 *
 * <p>
 * {@code REPORT_AUTHOR}, as {@code /api/queries/run-sql}, with which the same person can already drop or change anything
 * in the copy, and only on a connection the caller's plan allows. A machine token may look but not reset: on the copy
 * it only reads.
 * </p>
 */
@RestController
@RequestMapping(value = "/api/connections", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.CONNECTIONS)
public class DatazeusWorkingCopyController {

	private static final Logger log = LoggerFactory.getLogger(DatazeusWorkingCopyController.class);

	private final DatazeusSessions sessions;
	private final LimitsService limitsService;

	public DatazeusWorkingCopyController(DatazeusSessions sessions, LimitsService limitsService) {
		this.sessions = sessions;
		this.limitsService = limitsService;
	}

	@Operation(summary = "Whether a DataZeus dataset has a working copy, and whether its shipped file changed since")
	@GetMapping(value = "/{connectionId}/working-copy", consumes = MediaType.ALL_VALUE)
	public Mono<Map<String, Object>> workingCopy(@PathVariable String connectionId) {
		String code = datazeusDataset(connectionId);
		return Mono.fromCallable(() -> sessions.workingCopyOf(code));
	}

	@Operation(summary = "Puts a DataZeus dataset back as it shipped, for everyone: its working copy made again")
	@PostMapping(value = "/{connectionId}/working-copy/reset", consumes = MediaType.ALL_VALUE)
	public Mono<Map<String, Object>> reset(@PathVariable String connectionId) {
		String code = datazeusDataset(connectionId);
		Authentication caller = SecurityContextHolder.getContext().getAuthentication();
		if (caller instanceof MachineTokens.Caller)
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "A machine token only reads a DataZeus dataset");
		String who = caller != null ? caller.getName() : "anonymous";
		return Mono.fromCallable(() -> {
			try {
				sessions.reset(code);
			} catch (FileNotFoundException e) {
				throw new ResponseStatusException(HttpStatus.CONFLICT, "The shipped file of " + code + " is missing", e);
			}
			log.info("DataZeus dataset {} reset to the shipped data by {}", code, who);
			return sessions.workingCopyOf(code);
		});
	}

	/** The dataset's code, once it is one and the caller's plan allows its connection (as run-sql checks). */
	private String datazeusDataset(String connectionId) {
		if (!DatazeusDatasets.usesWorkingCopies() || !DatazeusDatasets.isDatazeusCode(connectionId))
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No DataZeus dataset " + connectionId);
		limitsService.assertConnectionAllowed(connectionId);
		return connectionId;
	}
}
