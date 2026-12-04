package com.sourcekraft.documentburster.context;

import java.util.List;
import java.util.Map;

/**
 * How a data script hands over its rows, besides storing them itself ({@code ctx.reportData = rows},
 * {@code ctx.reportData('id', rows)}): the shorter form, where the script, or a {@code component('id') { }}
 * block, simply ends with its rows.
 *
 * <ul>
 * <li>Stored rows win: when the script or the block stored rows, the value it ends with is not looked at.</li>
 * <li>Only rows count: a list of maps (column name -> value). A script ending with
 * {@code ctx.reportColumnNames = [...]} or a {@code log.info(...)} hands over nothing.</li>
 * <li>Inside a block, {@code ctx.reportData = rows} are the block's rows, and {@code ctx.reportData('id', rows)} with
 * another id than the block's stops with an error naming both.</li>
 * </ul>
 */
public final class DataScriptRows {

	private DataScriptRows() {
	}

	/** True for rows: a list whose every item is a map (an empty list too). */
	public static boolean areRows(Object value) {
		if (!(value instanceof List))
			return false;
		for (Object row : (List<?>) value)
			if (!(row instanceof Map))
				return false;
		return true;
	}

	/** Marks the {@code component('id') { }} block that starts now; returns the block it runs in, if any. */
	public static String enterComponent(BurstingContext ctx, String id) {
		String outer = ctx.componentInRun;
		ctx.componentInRun = id;
		return outer;
	}

	/** Marks the end of a block, back to the one it ran in (null: none). */
	public static void leaveComponent(BurstingContext ctx, String outer) {
		ctx.componentInRun = outer;
	}

}
