package com.sourcekraft.documentburster.common.db;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.sourcekraft.documentburster.utils.DumpToString;

public class ReportDataResult extends DumpToString {
	public List<LinkedHashMap<String, Object>> data;
	public List<String> reportColumnNames;
	public long executionTimeMs;
	public int totalRows;
	@JsonProperty("last_page")
	public int lastPage;  // total pages for remote pagination (ceil(totalRows / pageSize))
	public boolean truncated;

	// Entity-specific rendering fields
	public String entityCode;
	public String renderedHtml;

	/** The filter values that {@code renderedHtml} was filled with, for the scripts in it: only with a widget's own HTML. */
	@JsonInclude(JsonInclude.Include.NON_NULL)
	public Map<String, Object> params;
}
