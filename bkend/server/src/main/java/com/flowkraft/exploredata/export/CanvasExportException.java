package com.flowkraft.exploredata.export;

/**
 * A canvas that is not published as it is: a widget of it would draw nothing, or something else than was asked for, and the message says
 * which one and why. Nothing was written.
 */
public class CanvasExportException extends RuntimeException {

    /** The half of a widget that has to be put right. */
    public enum At { question, code }

    /** The widget it is about, or {@code null} if unknown. */
    public final String widgetId;

    public final At at;

    public CanvasExportException(String message, String widgetId) {
        this(message, widgetId, At.question);
    }

    public CanvasExportException(String message, String widgetId, At at) {
        super(message);
        this.widgetId = widgetId;
        this.at = at;
    }
}
