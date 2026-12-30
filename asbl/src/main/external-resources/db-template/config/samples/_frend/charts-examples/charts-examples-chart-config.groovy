/*
 * Chart Examples Showcase
 *
 * A chart is drawn by Chart.js (https://www.chartjs.org/) from the rows of the data script. This DSL says the few
 * things a chart of rows needs and Chart.js has no word for; everything else is Chart.js's own, in its own words.
 *
 *   chart {
 *     type 'bar'                 ← bar, row (bars lying down), line, area, combo (bars and lines), pie, doughnut,
 *                                  funnel, waterfall, scatter, bubble, boxplot, radar, polarArea
 *     data {
 *       labelField 'Region'      ← the column that names the bars, the slices or the points
 *       datasets {
 *         dataset {
 *           field 'Sales'        ← the column with the numbers
 *           label 'Sales'        ← from here on native Chart.js: backgroundColor, borderDash, tension, yAxisID, ...
 *         }
 *       }
 *     }
 *
 *     format 'currency'; currency 'USD'; decimals 0; compact true      ← how its numbers are written, everywhere on the chart
 *     sort 'largest'; topN 10; others true                             ← the order, how many, and one bar for the rest
 *     stacked true                                                     ← on top of each other; 'percent' for shares of 100%
 *     goal 50000; goalLabel 'Plan'                                     ← a line to reach; goalField 'Target' for one per name
 *     valueLabels true                                                 ← the numbers on the chart itself
 *
 *     options { ... }            ← native Chart.js options: they stand over everything above
 *   }
 *
 * SAY ONLY WHAT IS DIFFERENT. The colors (those of the page, light or dark), a legend where there is more than one
 * series, the axes, the tooltips and the shares on a pie come by themselves, and a chart that leaves them alone
 * keeps matching the page it is on. Name a color only when the color means something.
 *
 * A chart on a dashboard has its title over its tile, and the dashboard says the currency once for all of them. These
 * examples stand alone, each under the name of its chart type, so each one carries its own title and its own currency.
 *
 * ⚠️  IMPORTANT: these examples use named blocks as a SHOWCASE CONVENIENCE only
 *
 * ALL examples use chart('name') { ... } because they are packed into a
 * SINGLE report file so they can all be previewed in one place. The names keep
 * each example's config and data separate within this one showcase report.
 *
 * In real-world usage, the typical case is ONE chart per report.
 * Use the UNNAMED syntax, this is the default and correct starting point:
 *
 *   chart {               ← no name, no quotes, no parentheses
 *     type 'bar'
 *     data {
 *       labelField 'Month'
 *       datasets {
 *         dataset { field 'Revenue'; label 'Revenue' }
 *       }
 *     }
 *     format 'currency'; currency 'USD'
 *   }
 *
 * And in the data script: ctx.reportData = rows  ← no component block
 *
 * Use named blocks (chart('myId') { ... }) ONLY when a single report
 * needs multiple tabulators, charts, or pivot tables together, the
 * "Multi-Component Reports" aggregator pattern described at:
 * https://datapallas.com/docs/bi-analytics/performance-real-time#multi-component-reports
 */

// ═══════════════════════════════════════════════════════════════════════════════
// TIER 1 — Every dashboard has these (>90%)
// ═══════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// #1  Monthly Sales Trend — Line Chart
//     THE universal chart. If a dashboard has one chart, it's a line showing
//     a metric over time — revenue, pipeline, MRR, stock price, traffic.
//     Used by: CRM, ERP, Finance, SaaS, Operations — every app type
// ─────────────────────────────────────────────────────────────────────────────
chart('monthlySalesTrend') {
  type 'line'
  data {
    labelField 'Month'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
    }
  }
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Monthly Sales Trend' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #2  Sales by Region — Bar Chart
//     A single metric compared across categories — the simplest bar chart
//     users reach for. "Sales by region", "output by plant", "income by source".
//     Used by: CRM, ERP, Finance, SaaS — every app type
// ─────────────────────────────────────────────────────────────────────────────
chart('salesByRegion') {
  type 'bar'
  data {
    labelField 'Region'
    datasets {
      dataset { field 'Sales'; label 'Sales' }
    }
  }
  sort 'largest'
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Sales by Region' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #3  Revenue vs Expenses — Grouped Bar Chart
//     P&L side-by-side in every ERP and finance dashboard. "Revenue vs Cost",
//     "This Year vs Last Year", "Budget vs Actual" — always two bars per
//     category so managers can compare at a glance.
//     Key: one dataset per bar of the group.
//     Used by: ERP, Finance, SaaS — any app comparing two metrics side-by-side
// ─────────────────────────────────────────────────────────────────────────────
chart('revenueVsExpenses') {
  type 'bar'
  data {
    labelField 'Quarter'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
      dataset { field 'Expenses'; label 'Expenses' }
    }
  }
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Revenue vs Expenses by Quarter' } }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TIER 2 — Very common (70-90%)
// ═══════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// #4  Expense Breakdown — Pie Chart
//     "Where does the money go?" Every finance team, every budget review,
//     every department head meeting. Pie is the go-to for showing proportions
//     of a whole — expense categories, revenue sources, cost centers.
//     Key: each slice carries its share by itself; valueLabels 'both' adds the amount.
//     Used by: Finance, ERP, CRM, SaaS — any app showing proportions of a whole
// ─────────────────────────────────────────────────────────────────────────────
chart('expenseBreakdown') {
  type 'pie'
  data {
    labelField 'Category'
    datasets {
      dataset { field 'Amount'; label 'Expenses' }
    }
  }
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Expense Breakdown by Category' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #5  Revenue and Profit Margin — Dual Y-Axis Mixed Chart
//     Executive KPI dashboard: Revenue ($, bars, left axis) + Profit Margin
//     (%, line, right axis). CFOs and VPs of Sales always want to see the
//     dollar amount alongside the percentage in one view.
//     Key: type 'combo' draws the first dataset as bars and the others as lines;
//     yAxisID 'y1' gives a dataset the axis on the right. No format here: one would
//     count for both, and their names already say it, money for a revenue and a
//     percentage for a margin with a (%).
//     Used by: ERP, Finance, SaaS — executive dashboards correlating $ with %
// ─────────────────────────────────────────────────────────────────────────────
chart('revenueAndProfitMargin') {
  type 'combo'
  data {
    labelField 'Quarter'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
      dataset { field 'ProfitMargin'; label 'Profit Margin (%)'; yAxisID 'y1' }
    }
  }
  currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Revenue & Profit Margin' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #6  Quarterly Revenue by Product Line — Stacked Bar Chart
//     "How much of Q3 revenue came from each product line?" Stacked bars show
//     composition over time — extremely common in ERP product analytics,
//     SaaS plan-level MRR breakdowns, and regional contribution reports.
//     Key: stacked true; stacked 'percent' makes every bar 100%.
//     Used by: ERP, SaaS, Finance — composition analysis over time periods
// ─────────────────────────────────────────────────────────────────────────────
chart('quarterlyRevenueByProduct') {
  type 'bar'
  data {
    labelField 'Quarter'
    datasets {
      dataset { field 'Software'; label 'Software' }
      dataset { field 'Services'; label 'Professional Services' }
      dataset { field 'Support'; label 'Support & Maintenance' }
    }
  }
  stacked true
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Quarterly Revenue by Product Line' } }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TIER 3 — Common in specific domains (40-70%)
// ═══════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// #7  Portfolio Allocation — Doughnut Chart
//     Financial apps: investment portfolio split, fund allocation, asset class
//     weights. Also used for market share, product revenue mix. Doughnut with
//     cutout is the modern alternative to pie when you want to show a KPI or
//     total in the center hole.
//     Key: format 'percent100' for numbers counted to a hundred, 35 is 35%
//     ('percent' is for fractions, 0.35 is 35%); cutout is Chart.js's own.
//     Used by: Finance, SaaS, CRM — portfolio views, market share, plan mix
// ─────────────────────────────────────────────────────────────────────────────
chart('portfolioAllocation') {
  type 'doughnut'
  data {
    labelField 'AssetClass'
    datasets {
      dataset { field 'Allocation'; label 'Portfolio Weight' }
    }
  }
  format 'percent100'
  options {
    cutout '60%'
    plugins { title { display true; text 'Portfolio Allocation by Asset Class' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #8  Budget vs Actual Spending — Area Chart
//     Financial planning: budget as a filled area, actual spend as a dashed line
//     over it. Also used for sales target tracking ("target zone" vs actual),
//     project spend monitoring, and forecast vs reality comparisons.
//     Key: the areas of an area chart stand on each other; stacked false draws
//     each one from zero. fill and borderDash are Chart.js's own.
//     Used by: Finance, ERP, Operations — budget tracking, forecast vs actual
// ─────────────────────────────────────────────────────────────────────────────
chart('budgetVsActual') {
  type 'area'
  data {
    labelField 'Month'
    datasets {
      dataset { field 'Budget'; label 'Budget' }
      dataset { field 'Actual'; label 'Actual Spending'; fill false; borderDash([5, 5]) }
    }
  }
  stacked false
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Budget vs Actual Spending' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #9  Top 10 Customers by Revenue — Horizontal Bar Chart
//     CRM ranking reports: "Top 10 Customers", "Top Products by Units Sold",
//     "Sales Leaderboard by Rep". Horizontal bars are the natural choice for
//     ranked lists where category labels (company names) are long.
//     Key: type 'row' lays the bars down; sort and topN make the ranking.
//     Used by: CRM, ERP, SaaS — ranked lists, leaderboards, Pareto analysis
// ─────────────────────────────────────────────────────────────────────────────
chart('topCustomersByRevenue') {
  type 'row'
  data {
    labelField 'Customer'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
    }
  }
  sort 'largest'
  topN 10
  format 'currency'; currency 'USD'; decimals 0
  options {
    plugins { title { display true; text 'Top 10 Customers by Revenue' } }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TIER 4 — Specialized but important (10-30%)
// ═══════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// #10 Employee Performance Review — Radar Chart
//     HR: comparing an employee's scores across 6-8 skill dimensions against
//     the team average. Also used for supplier evaluation scorecards and
//     product feature comparison matrices.
//     Key: scales { r { ... } } is Chart.js's own; the scores go from 0 to 10,
//     whatever the best one here is.
//     Used by: HR, Operations, ERP — performance reviews, supplier scorecards
// ─────────────────────────────────────────────────────────────────────────────
chart('employeePerformance') {
  type 'radar'
  data {
    labelField 'Skill'
    datasets {
      dataset { field 'EmployeeScore'; label 'Employee' }
      dataset { field 'TeamAverage'; label 'Team Average' }
    }
  }
  options {
    plugins { title { display true; text 'Performance Review: Skills Assessment' } }
    scales { r { min 0; max 10 } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #11 Customer Satisfaction by Channel — Polar Area Chart
//     Customer success / quality teams: NPS or CSAT scores broken down by
//     support channel (phone, email, chat, in-person). Each wedge's radius
//     shows the score magnitude — useful when categories aren't parts of a
//     whole but each has an independent score.
//     Key: valueLabels 'number' writes the scores, where a pie writes the shares.
//     Used by: CRM, SaaS — customer success teams, NPS/CSAT analysis
// ─────────────────────────────────────────────────────────────────────────────
chart('customerSatisfaction') {
  type 'polarArea'
  data {
    labelField 'Channel'
    datasets {
      dataset { field 'SatisfactionScore'; label 'CSAT Score' }
    }
  }
  valueLabels 'number'
  options {
    plugins { title { display true; text 'Customer Satisfaction by Support Channel' } }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #12 Goal Line and Value Labels — Bar Chart
//    Who reached the target? goal draws one line across the chart, goalLabel names it,
//    valueLabels writes each number on its bar and sort makes it a ranking.
//    Used by: CRM, Finance, Operations — sales targets, quotas, service levels
// ─────────────────────────────────────────────────────────────────────────────
chart('salesVsGoal') {
  type 'bar'
  data {
    labelField 'Rep'
    datasets {
      dataset { field 'Sales'; label 'Sales' }
    }
  }
  sort 'largest'
  goal 50000; goalLabel 'Goal'
  valueLabels true
  format 'currency'; currency 'USD'; compact true
  options {
    plugins { title { display true; text 'Sales by Rep against the Goal' } }
  }
}
