package com.flowkraft.ai.prompts;

import java.util.List;

public final class PivotTableDslConfigure {

    private PivotTableDslConfigure() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "PIVOT_TABLE_DSL_CONFIGURE",
            "Configure Pivot Table",
            "Generates a complete Pivot Table DSL configuration script based on user requirements.",
            List.of("dsl", "pivot-table", "configuration"),
            "DSL Configuration",
            """
You are an expert at configuring Pivot Tables using the Groovy DSL for DataPallas.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE PIVOT TABLE HERE]
</REQUIREMENT>

<EXAMPLE_DSL>
/*
 Pivot Table Groovy DSL
 Docs: https://datapallas.com/docs/bi-analytics/web-components/pivottables
 Data comes from ctx.reportData by default - no need to specify it
*/

pivotTable {
  // ─────────────────────────────────────────────────────────────────────────────
  // ROW FIELDS - which columns to use as row headers (group by)
  // ─────────────────────────────────────────────────────────────────────────────
  rows 'region', 'country'

  // ─────────────────────────────────────────────────────────────────────────────
  // COLUMN FIELDS - which columns to pivot across horizontally
  // ─────────────────────────────────────────────────────────────────────────────
  cols 'year', 'quarter'

  // ─────────────────────────────────────────────────────────────────────────────
  // VALUE FIELDS - which columns to aggregate
  // ─────────────────────────────────────────────────────────────────────────────
  values 'revenue'

  // ─────────────────────────────────────────────────────────────────────────────
  // AGGREGATION - how to combine the values
  // ─────────────────────────────────────────────────────────────────────────────
  // Without it, each value is combined the way that tells the truth about it: amounts are added up,
  // an average is averaged, and without a value the rows are counted. Set it only for another way.
  // One of: count, countUnique, listUnique, sum, integerSum, average, median,
  // sampleVariance, sampleStandardDeviation, minimum, maximum, first, last,
  // sumOverSum, sumAsFractionOfTotal, sumAsFractionOfRows, sumAsFractionOfColumns,
  // countAsFractionOfTotal, countAsFractionOfRows, countAsFractionOfColumns
  aggregation 'sum'

  // ─────────────────────────────────────────────────────────────────────────────
  // TYPE - how to display the pivot
  // ─────────────────────────────────────────────────────────────────────────────
  // One of: table, heatmap, columnHeatmap, rowHeatmap, groupedColumnChart,
  // stackedColumnChart, groupedBarChart, stackedBarChart, lineChart, dotChart,
  // areaChart, scatterChart, pieChart, doughnutChart
  type 'table'

  // ─────────────────────────────────────────────────────────────────────────────
  // SORTING - row and column sort order
  // ─────────────────────────────────────────────────────────────────────────────
  // Options: key_a_to_z (alphabetical), value_a_to_z (by value ascending), value_z_to_a (by value descending)
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'

  // ─────────────────────────────────────────────────────────────────────────────
  // TOTALS - shown at the end of each row and under each column, unless switched off
  // ─────────────────────────────────────────────────────────────────────────────
  // rowTotals false
  // colTotals false
  // subtotals true               // a total under each group, with two or more row fields

  // ─────────────────────────────────────────────────────────────────────────────
  // FIELD LIST - on a dashboard, false shows the table alone; true (the default) lets the reader
  // drag the fields, pick another way to combine them and leave values out
  // ─────────────────────────────────────────────────────────────────────────────
  // fieldList false

  // ─────────────────────────────────────────────────────────────────────────────
  // TITLES AND FORMATS - per field, what it is called and how it is written
  // ─────────────────────────────────────────────────────────────────────────────
  // columnTitles {
  //   revenue 'Revenue, all channels'
  // }
  // columnFormats {
  //   revenue { format 'currency'; currency 'EUR'; decimals 0 }
  // }

  // ─────────────────────────────────────────────────────────────────────────────
  // EXCLUDE - values left out of the pivot: the field, then its values
  // ─────────────────────────────────────────────────────────────────────────────
  // exclude {
  //   status 'Inactive', 'Pending'
  //   region 'Unknown'
  // }

  // ─────────────────────────────────────────────────────────────────────────────
  // OPTIONS - tuning of the pivot's own controls
  // ─────────────────────────────────────────────────────────────────────────────
  options {
    menuLimit 500                // max values to show in filter dropdowns
    // unusedOrientationCutoff 85  // layout threshold: horizontal if fewer chars

    // Field visibility in the pivot's controls
    // hiddenAttributes 'id', 'internal_code'          // hide from everywhere
    // hiddenFromAggregators 'name', 'description'     // hide from the value dropdown
    // hiddenFromDragDrop 'total'                      // hide from the drag areas

    // Display order of a field's values
    // sorters {
    //   priority 'Critical', 'High', 'Medium', 'Low'
    //   region 'West', 'Central', 'East'
    // }

    // New fields computed from existing ones
    // derivedAttributes {
    //   fiscalQuarter 'dateFormat(orderDate, "%Y-Q%q")'   // 2024-Q3
    //   year          'dateFormat(orderDate, "%Y")'        // 2024
    //   month         'dateFormat(orderDate, "%Y-%m")'     // 2024-07
    // }
  }
}
</EXAMPLE_DSL>

Generate a Pivot Table DSL configuration script based on the requirement above. Use the example DSL as a reference for syntax.

IMPORTANT — be minimalistic:
- The pivot table's default configuration is already good. Your job is to add ONLY the minimum extra configuration needed to match the user's specific requirement — nothing more.
- Do not set options that repeat the default behavior (e.g. do not set rowOrder, colOrder, type, etc. unless the user specifically asked for non-default values).
- Only specify the rows, cols, values and aggregation that the user explicitly needs.
- Do not add options "just in case" or for completeness.

For more details and examples read: https://datapallas.com/docs/bi-analytics/web-components/pivottables

"""
            + AiPromptConstants.MULTI_COMPONENT_NOTE
            + """

Available data columns:
[INSERT COLUMN NAMES HERE]

Sample data (first rows):
[INSERT SAMPLE DATA HERE]

Script which generated the data:
[INSERT SCRIPT HERE]

Return only the DSL script — no explanations."""
        );
    }
}
