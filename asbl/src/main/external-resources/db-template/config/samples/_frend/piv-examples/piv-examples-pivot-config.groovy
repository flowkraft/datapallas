/*
 * Pivot Table Examples Showcase
 *
 * All examples use named pivotTable('id') { ... } blocks because they are
 * packed into a SINGLE report file so they can all be previewed in one place.
 *
 * In real-world usage, the typical case is ONE pivot table per report.
 * Use the UNNAMED syntax:
 *
 *   pivotTable {            <- no name, no quotes, no parentheses
 *     rows 'region'
 *     values 'revenue'
 *     aggregation 'sum'
 *     type 'table'
 *   }
 *
 * And in the data script: ctx.reportData = rows  <- no component block
 *
 * Use named blocks ONLY when a single report needs multiple components together.
 * See: https://datapallas.com/docs/bi-analytics/performance-real-time#multi-component-reports
 */

// ═══════════════════════════════════════════════════════════════════════════════
// Fundamentals
// ═══════════════════════════════════════════════════════════════════════════════

// Revenue by Region — Sum Pivot Table
pivotTable('salesByRegionSum') {
  rows 'region'
  values 'revenue'
  aggregation 'sum'
  type 'table'
}

// Order Count by Product x Quarter — Cross-Tab Pivot
pivotTable('orderCountByProductQuarter') {
  rows 'product'
  cols 'quarter'
  aggregation 'count'
  type 'table'
}

// Revenue by Region + Country, Product Line — Multi-Dimension Pivot
pivotTable('revenueMultiDimension') {
  rows 'region', 'country'
  cols 'productLine'
  values 'revenue'
  aggregation 'sum'
  type 'table'
}

// Average Order Value by Sales Channel — Average Aggregator
pivotTable('avgOrderValueByChannel') {
  rows 'salesChannel'
  values 'orderValue'
  aggregation 'average'
  type 'table'
}

// ═══════════════════════════════════════════════════════════════════════════════
// Filtering & Sorting
// ═══════════════════════════════════════════════════════════════════════════════

// Revenue by Category with Status Filter — Values Left Out
pivotTable('filteredByStatus') {
  rows 'category'
  values 'revenue'
  aggregation 'sum'
  type 'table'
  exclude {
    status 'Inactive', 'Pending'
  }
}

// Revenue Sorted Descending — Value-Based Row/Col Ordering
pivotTable('sortedRevenue') {
  rows 'region'
  cols 'year'
  values 'revenue'
  aggregation 'sum'
  type 'table'
  rowOrder 'value_z_to_a'
  colOrder 'key_a_to_z'
}

// Custom Sort Order for Regions — sorters
pivotTable('customSorters') {
  rows 'region'
  values 'revenue'
  aggregation 'sum'
  type 'table'
  options {
    sorters {
      region 'West', 'Central', 'East', 'International'
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════════

// Pipeline Value Heatmap — Heatmap Type
pivotTable('pipelineHeatmap') {
  rows 'dealStage'
  cols 'salesRep'
  values 'dealValue'
  aggregation 'sum'
  type 'heatmap'
}

// Pipeline Grouped Bar Chart — side-by-side bars per rep
pivotTable('pipelineGroupedBar') {
  rows 'dealStage'
  cols 'salesRep'
  values 'dealValue'
  aggregation 'sum'
  type 'groupedBarChart'
}

// Pipeline Line Chart — lines per rep across deal stages
pivotTable('pipelineLineChart') {
  rows 'dealStage'
  cols 'salesRep'
  values 'dealValue'
  aggregation 'sum'
  type 'lineChart'
}

// ═══════════════════════════════════════════════════════════════════════════════
// Aggregations
// ═══════════════════════════════════════════════════════════════════════════════

// Revenue per Unit — Sum over Sum Ratio
pivotTable('revenuePerUnit') {
  rows 'product'
  cols 'quarter'
  values 'revenue', 'quantity'
  aggregation 'sumOverSum'
  type 'table'
}

// Revenue as Percentage of Grand Total — Sum as Fraction of Total
pivotTable('fractionOfTotal') {
  rows 'region'
  cols 'productLine'
  values 'revenue'
  aggregation 'sumAsFractionOfTotal'
  type 'table'
}

// Unique Product Count per Region/Quarter — Count Unique Values
pivotTable('countUniqueValues') {
  rows 'region'
  cols 'quarter'
  values 'product'
  aggregation 'countUnique'
  type 'table'
}

// ═══════════════════════════════════════════════════════════════════════════════
// Advanced
// ═══════════════════════════════════════════════════════════════════════════════

// Derived Year Column from Date — derivedAttributes
pivotTable('derivedAttributes') {
  rows 'region'
  cols 'year'
  values 'revenue'
  aggregation 'sum'
  type 'table'
  options {
    derivedAttributes {
      year 'dateFormat(orderDate, "%y")'
      quarter 'dateFormat(orderDate, "Q%q")'
    }
  }
}

// Field Visibility Controls — all three restriction levels
pivotTable('fieldVisibility') {
  rows 'department'
  values 'salary'
  aggregation 'average'
  type 'table'
  options {
    hiddenAttributes 'employee_id', 'manager_id', 'created_at'
    hiddenFromAggregators 'employeeName', 'notes'
    hiddenFromDragDrop 'department'
  }
}

// Titles, Formats and Subtotals — a pivot to be read rather than explored
pivotTable('titlesAndSubtotals') {
  rows 'region', 'country'
  cols 'quarter'
  values 'net_amount'
  aggregation 'sum'
  subtotals true
  fieldList false
  columnTitles {
    region 'Region'
    country 'Country'
    quarter 'Quarter'
    net_amount 'Net Revenue'
  }
  columnFormats {
    net_amount { format 'currency'; decimals 0 }
  }
  currency 'EUR'
}

// ═══════════════════════════════════════════════════════════════════════════════
// Putting It All Together
// ═══════════════════════════════════════════════════════════════════════════════

// Sales Overview — Region x Product hierarchy across Quarters
pivotTable('salesOverview') {
  rows 'Region', 'Product'
  cols 'Quarter'
  values 'Revenue'
  aggregation 'sum'
  type 'table'
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
}
