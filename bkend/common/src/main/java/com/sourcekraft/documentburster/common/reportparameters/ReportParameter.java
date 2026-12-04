package com.sourcekraft.documentburster.common.reportparameters;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.sourcekraft.documentburster.utils.DumpToString;

/**
 * One parameter of a report, as its DSL declares it: {@code parameter('id') { type 'date'; ... }}.
 * The {@code /config} answer carries these fields under the same names; a field with no value is left out.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ReportParameter extends DumpToString {

	public String id;

	/** {@code string}, {@code integer}, {@code decimal}, {@code boolean}, {@code date} or {@code datetime}. */
	public String type;

	public String label;
	public String description;
	public String defaultValue;

	public Boolean required;

	/** A value, or a {@link ParamRef} to another parameter. */
	public Object min;
	public Object max;

	public Integer maxLength;
	public String pattern;

	/** {@code text}, {@code date}, {@code datetime}, {@code select}, {@code multiselect}, {@code radio}, {@code checkbox} or {@code dateRange}. */
	public String control;
	public String format;

	/** One SQL text, or a list of {@code {value, label}}; the server answers the SQL as rows. */
	public Object choices;

	/** The other parameters the choices' SQL names, written by the server when it answers that SQL. */
	public List<String> choicesDependOn;

	public Boolean searchable;
}
