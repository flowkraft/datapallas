package com.sourcekraft.documentburster.cli;

import java.time.temporal.Temporal;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;

import picocli.CommandLine.Model.CommandSpec;
import picocli.CommandLine.Option;
import picocli.CommandLine.Spec;

/**
 * Picocli mixin for a command's answer on the screen: words for a person or, with --json, one line of JSON for scripts.
 * Every command answers in the same shape: {"status":"ok","details":...}. A command that fails throws, and
 * DocumentBurster says why: {"status":"error","message":"..."}.
 */
public class JsonOutputMixin {

    /** The option's name on the command line. */
    public static final String JSON = "--json";

    /** Writes a date or a time of a query's rows as the text the table shows. */
    public static final ObjectMapper MAPPER = new ObjectMapper().registerModule(new SimpleModule()
            .addSerializer(Temporal.class, ToStringSerializer.instance)
            .addSerializer(Date.class, ToStringSerializer.instance));

    @Spec(Spec.Target.MIXEE)
    private CommandSpec command;

    @Option(names = JSON, description = "Emit machine-readable JSON instead of human text")
    public boolean json = false;

    /** The command's answer: {@code said} for a person, {@code details} (an object or a list of objects) with --json. */
    public void answer(String said, Object details) throws JsonProcessingException {
        command.commandLine().getOut().println(json ? line("ok", "details", details) : said);
    }

    /** What a command that failed answers with --json. */
    public static String error(String message) {
        try {
            return line("error", "message", message);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String line(String status, String name, Object value) throws JsonProcessingException {
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("status", status);
        answer.put(name, value);
        return MAPPER.writeValueAsString(answer);
    }
}
