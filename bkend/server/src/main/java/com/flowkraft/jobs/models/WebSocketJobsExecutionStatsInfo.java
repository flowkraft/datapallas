package com.flowkraft.jobs.models;

import java.util.stream.Stream;

public class WebSocketJobsExecutionStatsInfo {

    private String eventType;
    private Stream<FileInfo> filesPayload;
    private int exitValue;
    private String exceptionMessage;
    /** stats.logs: the log files emptied on the server before filesPayload was measured (LogsService). */
    private long logFilesEmptied;

    public WebSocketJobsExecutionStatsInfo(String eventType) {
        this.eventType = eventType;
    }

    public WebSocketJobsExecutionStatsInfo(String eventType, Stream<FileInfo> filesPayload) {
        this.eventType = eventType;
        this.filesPayload = filesPayload;
    }

    public WebSocketJobsExecutionStatsInfo(String eventType, int exitValue) {
        this.eventType = eventType;
        this.exitValue = exitValue;
    }

    // Getters
    public String getEventType() {
        return eventType;
    }

    public Stream<FileInfo> getFilesPayload() {
        return filesPayload;
    }

    public int getExitValue() {
        return exitValue;
    }

    public String getExceptionMessage() {
        return exceptionMessage;
    }

    public long getLogFilesEmptied() {
        return logFilesEmptied;
    }

    // Setters
    public void setEventType(String eventType) {
        this.eventType = eventType;
    }

    public void setFilesPayload(Stream<FileInfo> filesPayload) {
        this.filesPayload = filesPayload;
    }

    public void setExitValue(int exitValue) {
        this.exitValue = exitValue;
    }

    public void setExceptionMessage(String exceptionMessage) {
        this.exceptionMessage = exceptionMessage;
    }

    public void setLogFilesEmptied(long logFilesEmptied) {
        this.logFilesEmptied = logFilesEmptied;
    }

    // Optional: toString, equals, hashCode
    @Override
    public String toString() {
        return "WebSocketJobsExecutionStatsInfo{" +
            "eventType='" + eventType + '\'' +
            ", filesPayload=" + filesPayload +
            ", exitValue=" + exitValue +
            ", exceptionMessage='" + exceptionMessage + '\'' +
            '}';
    }
}