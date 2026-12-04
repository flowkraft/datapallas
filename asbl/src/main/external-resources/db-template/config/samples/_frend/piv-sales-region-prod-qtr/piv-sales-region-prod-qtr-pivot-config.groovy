/*
 * Pivot Table DSL - Sales Analysis
 * Analyze sales by Region and Product across Quarters
 */
pivotTable {
  // Row grouping: Region → Product hierarchy
  rows 'Region', 'Product'
  
  // Column grouping: Quarters across the top
  cols 'Quarter'
  
  // Value to aggregate
  values 'Revenue'
  
  // Aggregation method
  aggregation 'sum'
  
  // Display as table
  type 'table'
  
  // Sort alphabetically
  rowOrder 'key_a_to_z'
  colOrder 'key_a_to_z'
}