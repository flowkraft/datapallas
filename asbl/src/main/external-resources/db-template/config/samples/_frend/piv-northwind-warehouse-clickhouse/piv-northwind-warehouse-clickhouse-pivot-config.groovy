/*
 * Northwind Warehouse Pivot - ClickHouse Engine
 * Analyze ~8,000 sales transactions across countries, categories, quarters
 */
pivotTable {
  // Row grouping: Country → Category hierarchy
  rows 'customer_country', 'category_name'

  // Column grouping: Year-Quarter across the top
  cols 'year_quarter'

  // Value to aggregate
  values 'net_revenue'

  // Aggregation method
  aggregation 'sum'

  // Display as table
  type 'table'

  // Sort alphabetically
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'

  // Explicit table/view name in ClickHouse
  table 'vw_sales_detail'

  options {
    // Hide internal key from the UI (not useful for OLAP analysis)
    hiddenAttributes 'sales_key'

    // Hide non-aggregatable text fields from the value dropdown
    hiddenFromAggregators 'sales_key', 'customer_country', 'customer_name', 'continent', 'category_name', 'product_name', 'employee_name', 'month_name', 'year_quarter', 'year', 'quarter'
  }
}