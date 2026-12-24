package com.flowkraft.ai.prompts;

import java.util.List;

public final class ChartDslConfigure {

    private ChartDslConfigure() {}

    public static PromptDefinition create() {
        return new PromptDefinition(
            "CHART_DSL_CONFIGURE",
            "Configure Chart",
            "Generates a complete Chart DSL configuration script based on user requirements.",
            List.of("dsl", "chart", "configuration", "chartjs"),
            "DSL Configuration",
            """
You are an expert at configuring Charts using the Groovy DSL for DataPallas. The DSL is aligned with Chart.js — options pass through directly to the Chart.js configuration.

<REQUIREMENT>
[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE CHART HERE]
</REQUIREMENT>

<EXAMPLE_DSL>
/*
 Chart Groovy DSL - aligned 1:1 with Chart.js
 Docs: https://www.chartjs.org/docs/latest/configuration/
 Data comes from ctx.reportData by default - no need to specify it

 DSL-specific: labelField, seriesField and field, how its numbers are written (format, currency, decimals, compact),
 and what stands under WHAT IT SHOWS. Everything else is verbatim Chart.js vocabulary.
*/

chart {
  // ─────────────────────────────────────────────────────────────────────────────
  // CHART TYPE
  // ─────────────────────────────────────────────────────────────────────────────
  // Types: bar, row (bars lying down), line, area, combo (bars and lines), pie, doughnut, funnel, waterfall, scatter, bubble,
  //        boxplot, radar, polarArea
  type 'bar'

  // ─────────────────────────────────────────────────────────────────────────────
  // DATA - mirrors Chart.js data { labels, datasets } structure
  // ─────────────────────────────────────────────────────────────────────────────
  data {
    labelField 'region'               // DSL-only: which reportData column → X-axis labels

    datasets {
      // Full-featured dataset example
      dataset {
        // Core DSL property
        field 'revenue'               // DSL-only: which reportData column → dataset values

        // All other properties are native Chart.js dataset properties (passthrough via catch-all)
        label 'Revenue'               // legend label
        backgroundColor 'rgba(78, 121, 167, 0.5)'  // fill color (can use rgba)
        borderColor '#4e79a7'         // line/border color
        type 'bar'                    // override chart type for this dataset (mixed charts)

        // Axis assignment (for multiple axes)
        yAxisID 'y'                   // which Y axis to use
        xAxisID 'x'                   // which X axis to use

        // Line/Area chart options
        borderWidth 2                 // line thickness
        fill false                    // fill area under line (true|false|'origin'|'start'|'end')
        tension 0.4                   // line curve tension (0 = straight, 1 = very curved)
        pointRadius 4                 // data point size
        pointStyle 'circle'           // circle|cross|crossRot|dash|line|rect|rectRounded|rectRot|star|triangle

        // Display options
        hidden false                  // hide dataset initially
        order 0                       // drawing order (lower = drawn first)
      }

      // Compact one-line examples (all properties are native Chart.js)
      dataset { field 'sales'; label 'Sales'; backgroundColor '#4e79a7'; borderColor '#4e79a7' }
      dataset { field 'profit'; label 'Profit'; backgroundColor '#e15759'; borderColor '#e15759'; type 'line' }
      dataset { field 'cost'; label 'Cost'; backgroundColor '#59a14f'; borderColor '#59a14f'; fill true; tension 0.3 }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // ITS NUMBERS - on the axes, in the tooltips and in the labels; left out, the column's name says it
  // ─────────────────────────────────────────────────────────────────────────────
  format 'currency'                 // number|currency|percent (0.73 is 73%)|percent100 (73 is 73%)|raw
  currency 'EUR'                    // ISO code, for the currency format
  decimals 0
  compact true                      // 1.2K for 1,234
  columnFormats { order_date { dateUnit 'day-of-week' } }   // a 1 is Monday: day-of-week|month-of-year|quarter-of-year|hour-of-day

  // ─────────────────────────────────────────────────────────────────────────────
  // WHAT IT SHOWS - each of them only when asked for
  // ─────────────────────────────────────────────────────────────────────────────
  sort 'largest'                    // largest|smallest|name; left out: the order of the data
  topN 10                           // the ten largest names
  others true                       // ... and one bar 'Other' for all the rest
  stacked true                      // true|'percent' (each bar as 100%)
  valueLabels true                  // the numbers on the bars, the names on points; on a pie or a funnel also 'percent'|'both'
  total 'Gross profit'              // waterfall: the name of its last bar, or false for none
  trendLine true                    // scatter|bubble: a straight line through the points
  goal 50000                        // a line to reach; or goalField 'target' for one per name
  goalLabel 'Plan'

  // ─────────────────────────────────────────────────────────────────────────────
  // CHART.JS OPTIONS - full passthrough to Chart.js configuration
  // ─────────────────────────────────────────────────────────────────────────────
  options {
    responsive true
    maintainAspectRatio true

    plugins {
      title { display true; text 'Sales by Region' }
      legend { position 'bottom' }    // top|bottom|left|right
      tooltip { enabled true }
    }

    scales {
      y {
        beginAtZero true
        title { display true; text 'Value' }
        // A second axis on the right: write yAxisID 'y1' in the dataset that belongs to it
      }
      x {
        title { display true; text 'Region' }
      }
    }

    // Animation
    animation { duration 1000 }
  }
}
</EXAMPLE_DSL>

Generate a Chart DSL configuration script based on the requirement above. Use the example DSL as a reference for syntax.

IMPORTANT — be minimalistic:
- Chart.js default configuration is already good. Your job is to add ONLY the minimum extra configuration needed to match the user's specific requirement — nothing more.
- Do not set options that repeat the default behavior (e.g. do not set responsive, maintainAspectRatio, animation, etc. unless the user specifically asked for non-default values).
- Only define datasets the user asked for. Only add scales, plugins, or styling that the user explicitly needs.
- Do not add options "just in case" or for completeness.

For more details and examples read: https://datapallas.com/docs/bi-analytics/web-components/charts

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
