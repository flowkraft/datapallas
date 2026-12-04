package com.flowkraft.ai;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.annotation.PostConstruct;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowkraft.ai.prompts.AiPromptRegistry;
import com.flowkraft.ai.prompts.PromptDefinition;
import com.flowkraft.common.ApiAreas;
import com.flowkraft.common.ErrorAnswer;
import com.sourcekraft.documentburster.utils.Utils;

import reactor.core.publisher.Mono;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * Serves the AI prompt templates: the AI Copilot's own, from {@link AiPromptRegistry} at startup, and
 * the Agora agents' prompts, read fresh from the hub's prompt files on each request.
 *
 * Both Angular and Next.js consume the same prompts from this endpoint so
 * there is a single source of truth.
 *
 * The Agora's prompts live in JSON files, one per agent and one for everyone (the hub's Prompts tab
 * edits them, and each agent its own when asked):
 *   _apps/flowkraft/_ai-hub/agents-headquarter/office-&lt;agent&gt;/prompts/prompts-&lt;agent&gt;.json
 *   _apps/flowkraft/_ai-hub/agents-headquarter/shared-lobby/prompts/prompts-everyone.json
 * A file not written yet (the hub has not run) is read from the starter the hub ships, under
 * _apps/flowkraft/_ai-hub/ui-startpage/src/agents-lc/ (&lt;agent&gt;/prompts/ and _shared/prompts/); the
 * agents are the ones with a starter file. Read-only here, so they work while the hub is stopped.
 * Each prompt shows in category "Ask &lt;Agent&gt;" ("Ask Any Agent" for everyone's), with the id
 * "&lt;agent&gt;:&lt;prompt id&gt;".
 */
@RestController
@RequestMapping(value = "/api/system/ai-prompts", produces = MediaType.APPLICATION_JSON_VALUE)
@PreAuthorize("hasRole('REPORT_AUTHOR')")
@Tag(name = ApiAreas.SYSTEM)
public class AiPromptController {

    private static final Logger log = LoggerFactory.getLogger(AiPromptController.class);

    private static final String AI_HUB = "_apps/flowkraft/_ai-hub";
    private static final String EVERYONE = "everyone";
    /** The team's order (the hub's registry); an agent not named here comes after, by name. */
    private static final List<String> TEAM_ORDER = List.of("athena", "hephaestus", "hermes", "apollo", "mnemosyne");
    private static final ObjectMapper JSON = new ObjectMapper();

    /** Ordered map: promptId → { id, title, description, tags, category, promptText } */
    private final Map<String, Map<String, Object>> promptsById = new LinkedHashMap<>();

    @PostConstruct
    private void loadPrompts() {
        for (PromptDefinition p : AiPromptRegistry.all()) {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("id", p.id());
            entry.put("title", p.title());
            entry.put("description", p.description());
            entry.put("tags", p.tags());
            entry.put("category", p.category());
            entry.put("promptText", p.promptText());
            promptsById.put(p.id(), entry);
        }
        log.info("Loaded {} AI prompt templates from AiPromptRegistry", promptsById.size());
    }

    // ────────────────────────────────────────────────────────────────────────
    // The Agora's prompt files
    // ────────────────────────────────────────────────────────────────────────

    /** The agents with a starter prompts file, in the team's order, then everyone's file. */
    private static List<String> hubOwners(Path starters) {
        List<String> agents = new ArrayList<>();
        if (Files.isDirectory(starters)) {
            try (DirectoryStream<Path> dirs = Files.newDirectoryStream(starters, Files::isDirectory)) {
                for (Path d : dirs) {
                    String name = d.getFileName().toString();
                    if (name.matches("[a-z0-9-]+") && Files.isRegularFile(d.resolve("prompts").resolve("prompts-" + name + ".json")))
                        agents.add(name);
                }
            } catch (IOException e) {
                log.warn("Could not list the Agora's prompt starters in {}: {}", starters, e.getMessage());
            }
        }
        agents.sort((a, b) -> {
            int ia = TEAM_ORDER.indexOf(a), ib = TEAM_ORDER.indexOf(b);
            if (ia >= 0 || ib >= 0) return (ia < 0 ? Integer.MAX_VALUE : ia) - (ib < 0 ? Integer.MAX_VALUE : ib);
            return a.compareTo(b);
        });
        agents.add(EVERYONE);
        return agents;
    }

    /** Every prompt of the Agora's files, as this endpoint gives them (with their text). A broken file or prompt is left out. */
    private static List<Map<String, Object>> hubPrompts() {
        List<Map<String, Object>> out = new ArrayList<>();
        Path hub = Paths.get(Utils.resolvePathAgainstPortableDir(AI_HUB));
        Path starters = hub.resolve("ui-startpage").resolve("src").resolve("agents-lc");
        Path hq = hub.resolve("agents-headquarter");
        for (String owner : hubOwners(starters)) {
            boolean everyone = EVERYONE.equals(owner);
            String fileName = "prompts-" + owner + ".json";
            Path file = everyone ? hq.resolve("shared-lobby").resolve("prompts").resolve(fileName)
                    : hq.resolve("office-" + owner).resolve("prompts").resolve(fileName);
            if (!Files.isRegularFile(file))
                file = starters.resolve(everyone ? "_shared" : owner).resolve("prompts").resolve(fileName);
            if (!Files.isRegularFile(file)) continue;
            JsonNode prompts;
            try {
                prompts = JSON.readTree(new String(Files.readAllBytes(file), StandardCharsets.UTF_8)).path("prompts");
            } catch (IOException e) {
                log.warn("The Agora's prompts file {} cannot be read: {}", file, e.getMessage());
                continue;
            }
            if (!prompts.isObject()) continue;
            String category = everyone ? "Ask Any Agent" : "Ask " + Character.toUpperCase(owner.charAt(0)) + owner.substring(1);
            for (Iterator<Map.Entry<String, JsonNode>> it = prompts.fields(); it.hasNext();) {
                Map.Entry<String, JsonNode> e = it.next();
                JsonNode p = e.getValue();
                JsonNode title = p.path("title"), text = p.path("text");
                if (!e.getKey().matches("[a-z0-9-]{1,40}") || !title.isTextual() || title.asText().isBlank() || !text.isArray()) continue;
                List<String> lines = new ArrayList<>();
                text.forEach((l) -> { if (l.isTextual()) lines.add(l.asText()); });
                if (lines.size() != text.size()) continue;
                List<String> tags = new ArrayList<>();
                p.path("tags").forEach((t) -> { if (t.isTextual()) tags.add(t.asText()); });
                String description = p.path("description").isTextual() && !p.path("description").asText().isBlank()
                        ? p.path("description").asText() : (lines.isEmpty() ? "" : lines.get(0));
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("id", owner + ":" + e.getKey());
                entry.put("title", title.asText());
                entry.put("description", description);
                entry.put("tags", tags);
                entry.put("category", category);
                entry.put("promptText", String.join("\n", lines));
                out.add(entry);
            }
        }
        return out;
    }

    // ────────────────────────────────────────────────────────────────────────
    // Endpoints
    // ────────────────────────────────────────────────────────────────────────

    /** GET /api/system/ai-prompts — list all prompts (metadata only, no promptText): the AI Copilot's, then the Agora's */
    @Operation(summary = "The AI prompts, the AI Copilot's then the Agora's, without their text")
    @GetMapping(value = "", consumes = MediaType.ALL_VALUE)
    public Mono<List<Map<String, Object>>> listPrompts() {
        List<Map<String, Object>> list = new ArrayList<>();
        List<Map<String, Object>> all = new ArrayList<>(promptsById.values());
        all.addAll(hubPrompts());
        for (Map<String, Object> p : all) {
            Map<String, Object> meta = new LinkedHashMap<>(p);
            meta.remove("promptText");
            list.add(meta);
        }
        return Mono.just(list);
    }

    /** GET /api/system/ai-prompts/{promptId} — get a single prompt including its text (an Agora prompt: "agent:id", read fresh) */
    @Operation(summary = "One AI prompt, with its text")
    @GetMapping(value = "/{promptId}", consumes = MediaType.ALL_VALUE)
    public Mono<ResponseEntity<Map<String, Object>>> getPrompt(@PathVariable String promptId) {
        Map<String, Object> prompt = promptsById.get(promptId);
        if (prompt == null && promptId.contains(":"))
            prompt = hubPrompts().stream().filter((p) -> promptId.equals(p.get("id"))).findFirst().orElse(null);
        if (prompt == null) {
            return Mono.just(ErrorAnswer.of(HttpStatus.NOT_FOUND, "No such prompt: " + promptId));
        }
        return Mono.just(ResponseEntity.ok(prompt));
    }
}
