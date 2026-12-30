/*
 * Pivot Table Examples - Sample Data Generator
 *
 * This script provides IN-MEMORY SAMPLE DATA for the pivot table examples.
 * Each dataset is carefully crafted to demonstrate the specific pivot table
 * feature's strengths: aggregation for sum/count, cross-tabulation for
 * multi-dimension analysis, filtering for status exclusion, etc.
 *
 * In real-world reports, this script would typically fetch data from:
 *   - A database (or multiple databases)
 *   - REST APIs or web services
 *   - CSV/Excel files or other data sources
 * The inline data here is just for demonstration purposes.
 */

// ─────────────────────────────────────────────────────────────────────────────
// One component('id') { } block per visualization. Inside a dashboard each
// component asks for its own data (?componentId=<id>), and only its block runs;
// asked for none, every block runs. In a block, ctx.reportData = rows stores
// that component's data.
// ─────────────────────────────────────────────────────────────────────────────

log.info("Starting piv-examples data generation...")

// ─────────────────────────────────────────────────────────────────────────────
// salesByRegionSum — Revenue by Region (Sum)
// ─────────────────────────────────────────────────────────────────────────────
component('salesByRegionSum') {
    def salesByRegionData = [
        [region: 'North America', revenue: 342000],
        [region: 'North America', revenue: 285000],
        [region: 'Europe',        revenue: 289000],
        [region: 'Europe',        revenue: 198000],
        [region: 'Asia Pacific',  revenue: 198000],
        [region: 'Asia Pacific',  revenue: 156000],
        [region: 'Latin America', revenue: 134000],
        [region: 'Middle East',   revenue: 87000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = salesByRegionData
}

// ─────────────────────────────────────────────────────────────────────────────
// orderCountByProductQuarter — Order Count Cross-Tab
// ─────────────────────────────────────────────────────────────────────────────
component('orderCountByProductQuarter') {
    def orderCountData = [
        [product: 'Widget A', quarter: 'Q1'],
        [product: 'Widget A', quarter: 'Q1'],
        [product: 'Widget A', quarter: 'Q2'],
        [product: 'Widget A', quarter: 'Q3'],
        [product: 'Widget A', quarter: 'Q3'],
        [product: 'Widget A', quarter: 'Q4'],
        [product: 'Widget B', quarter: 'Q1'],
        [product: 'Widget B', quarter: 'Q2'],
        [product: 'Widget B', quarter: 'Q2'],
        [product: 'Widget B', quarter: 'Q3'],
        [product: 'Widget B', quarter: 'Q4'],
        [product: 'Widget B', quarter: 'Q4'],
        [product: 'Gadget X', quarter: 'Q1'],
        [product: 'Gadget X', quarter: 'Q2'],
        [product: 'Gadget X', quarter: 'Q3'],
        [product: 'Gadget X', quarter: 'Q3'],
        [product: 'Gadget X', quarter: 'Q4']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = orderCountData
}

// ─────────────────────────────────────────────────────────────────────────────
// revenueMultiDimension — Multi-Dimension Pivot
// ─────────────────────────────────────────────────────────────────────────────
component('revenueMultiDimension') {
    def multiDimData = [
        [region: 'North America', country: 'USA',     productLine: 'Software',  revenue: 245000],
        [region: 'North America', country: 'USA',     productLine: 'Services',  revenue: 98000],
        [region: 'North America', country: 'Canada',  productLine: 'Software',  revenue: 87000],
        [region: 'North America', country: 'Canada',  productLine: 'Services',  revenue: 42000],
        [region: 'Europe',        country: 'Germany', productLine: 'Software',  revenue: 156000],
        [region: 'Europe',        country: 'Germany', productLine: 'Services',  revenue: 67000],
        [region: 'Europe',        country: 'UK',      productLine: 'Software',  revenue: 134000],
        [region: 'Europe',        country: 'UK',      productLine: 'Services',  revenue: 58000],
        [region: 'Asia Pacific',  country: 'Japan',   productLine: 'Software',  revenue: 112000],
        [region: 'Asia Pacific',  country: 'Japan',   productLine: 'Services',  revenue: 45000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = multiDimData
}

// ─────────────────────────────────────────────────────────────────────────────
// avgOrderValueByChannel — Average Aggregator
// ─────────────────────────────────────────────────────────────────────────────
component('avgOrderValueByChannel') {
    def avgOrderData = [
        [salesChannel: 'Direct',      orderValue: 450],
        [salesChannel: 'Direct',      orderValue: 520],
        [salesChannel: 'Direct',      orderValue: 380],
        [salesChannel: 'Partner',     orderValue: 310],
        [salesChannel: 'Partner',     orderValue: 280],
        [salesChannel: 'Partner',     orderValue: 340],
        [salesChannel: 'Marketplace', orderValue: 125],
        [salesChannel: 'Marketplace', orderValue: 95],
        [salesChannel: 'Marketplace', orderValue: 180],
        [salesChannel: 'Enterprise',  orderValue: 2800],
        [salesChannel: 'Enterprise',  orderValue: 3500],
        [salesChannel: 'Enterprise',  orderValue: 4200]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = avgOrderData
}

// ─────────────────────────────────────────────────────────────────────────────
// filteredByStatus — Value Filter
// ─────────────────────────────────────────────────────────────────────────────
component('filteredByStatus') {
    def filteredData = [
        [category: 'Electronics', revenue: 185000, status: 'Active'],
        [category: 'Electronics', revenue: 12000,  status: 'Inactive'],
        [category: 'Clothing',    revenue: 134000, status: 'Active'],
        [category: 'Clothing',    revenue: 5000,   status: 'Pending'],
        [category: 'Food',        revenue: 98000,  status: 'Active'],
        [category: 'Food',        revenue: 8000,   status: 'Inactive'],
        [category: 'Furniture',   revenue: 76000,  status: 'Active'],
        [category: 'Furniture',   revenue: 3500,   status: 'Pending']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = filteredData
}

// ─────────────────────────────────────────────────────────────────────────────
// sortedRevenue — Sorted by Value Descending
// ─────────────────────────────────────────────────────────────────────────────
component('sortedRevenue') {
    def sortedRevenueData = [
        [region: 'West',    year: '2023', revenue: 198000],
        [region: 'West',    year: '2024', revenue: 245000],
        [region: 'West',    year: '2025', revenue: 278000],
        [region: 'Central', year: '2023', revenue: 156000],
        [region: 'Central', year: '2024', revenue: 167000],
        [region: 'Central', year: '2025', revenue: 189000],
        [region: 'East',    year: '2023', revenue: 312000],
        [region: 'East',    year: '2024', revenue: 345000],
        [region: 'East',    year: '2025', revenue: 398000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = sortedRevenueData
}

// ─────────────────────────────────────────────────────────────────────────────
// customSorters — Custom Sort Order
// ─────────────────────────────────────────────────────────────────────────────
component('customSorters') {
    def sortersData = [
        [region: 'East',          revenue: 312000],
        [region: 'Central',       revenue: 178000],
        [region: 'West',          revenue: 245000],
        [region: 'International', revenue: 89000],
        [region: 'East',          revenue: 287000],
        [region: 'Central',       revenue: 156000],
        [region: 'West',          revenue: 198000],
        [region: 'International', revenue: 67000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = sortersData
}

// ─────────────────────────────────────────────────────────────────────────────
// Pipeline renderers — separate datasets optimized per visualization
// ─────────────────────────────────────────────────────────────────────────────

// Heatmap — wide value range for dramatic color gradient
component('pipelineHeatmap') {
    def heatmapData = [
        [dealStage: 'Prospecting',   salesRep: 'Nora',  dealValue: 85000],
        [dealStage: 'Prospecting',   salesRep: 'Marco', dealValue: 65000],
        [dealStage: 'Prospecting',   salesRep: 'Priya', dealValue: 55000],
        [dealStage: 'Qualification', salesRep: 'Nora',  dealValue: 145000],
        [dealStage: 'Qualification', salesRep: 'Marco', dealValue: 115000],
        [dealStage: 'Qualification', salesRep: 'Priya', dealValue: 175000],
        [dealStage: 'Proposal',      salesRep: 'Nora',  dealValue: 240000],
        [dealStage: 'Proposal',      salesRep: 'Marco', dealValue: 180000],
        [dealStage: 'Proposal',      salesRep: 'Priya', dealValue: 150000],
        [dealStage: 'Negotiation',   salesRep: 'Nora',  dealValue: 310000],
        [dealStage: 'Negotiation',   salesRep: 'Marco', dealValue: 215000],
        [dealStage: 'Negotiation',   salesRep: 'Priya', dealValue: 265000],
        [dealStage: 'Closed Won',    salesRep: 'Nora',  dealValue: 155000],
        [dealStage: 'Closed Won',    salesRep: 'Marco', dealValue: 190000],
        [dealStage: 'Closed Won',    salesRep: 'Priya', dealValue: 130000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = heatmapData
}

// Grouped bar — larger individual values so side-by-side bars are clearly visible
component('pipelineGroupedBar') {
    def groupedBarData = [
        [dealStage: 'Prospecting',   salesRep: 'Nora',  dealValue: 120000],
        [dealStage: 'Prospecting',   salesRep: 'Marco', dealValue: 85000],
        [dealStage: 'Prospecting',   salesRep: 'Priya', dealValue: 95000],
        [dealStage: 'Qualification', salesRep: 'Nora',  dealValue: 195000],
        [dealStage: 'Qualification', salesRep: 'Marco', dealValue: 160000],
        [dealStage: 'Qualification', salesRep: 'Priya', dealValue: 230000],
        [dealStage: 'Proposal',      salesRep: 'Nora',  dealValue: 310000],
        [dealStage: 'Proposal',      salesRep: 'Marco', dealValue: 240000],
        [dealStage: 'Proposal',      salesRep: 'Priya', dealValue: 195000],
        [dealStage: 'Negotiation',   salesRep: 'Nora',  dealValue: 380000],
        [dealStage: 'Negotiation',   salesRep: 'Marco', dealValue: 270000],
        [dealStage: 'Negotiation',   salesRep: 'Priya', dealValue: 340000],
        [dealStage: 'Closed Won',    salesRep: 'Nora',  dealValue: 210000],
        [dealStage: 'Closed Won',    salesRep: 'Marco', dealValue: 255000],
        [dealStage: 'Closed Won',    salesRep: 'Priya', dealValue: 175000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = groupedBarData
}

// Line chart — values rise through pipeline stages then drop at close
component('pipelineLineChart') {
    def lineChartData = [
        [dealStage: 'Prospecting',   salesRep: 'Nora',  dealValue: 75000],
        [dealStage: 'Prospecting',   salesRep: 'Marco', dealValue: 55000],
        [dealStage: 'Prospecting',   salesRep: 'Priya', dealValue: 60000],
        [dealStage: 'Qualification', salesRep: 'Nora',  dealValue: 130000],
        [dealStage: 'Qualification', salesRep: 'Marco', dealValue: 100000],
        [dealStage: 'Qualification', salesRep: 'Priya', dealValue: 145000],
        [dealStage: 'Proposal',      salesRep: 'Nora',  dealValue: 210000],
        [dealStage: 'Proposal',      salesRep: 'Marco', dealValue: 165000],
        [dealStage: 'Proposal',      salesRep: 'Priya', dealValue: 175000],
        [dealStage: 'Negotiation',   salesRep: 'Nora',  dealValue: 280000],
        [dealStage: 'Negotiation',   salesRep: 'Marco', dealValue: 195000],
        [dealStage: 'Negotiation',   salesRep: 'Priya', dealValue: 240000],
        [dealStage: 'Closed Won',    salesRep: 'Nora',  dealValue: 160000],
        [dealStage: 'Closed Won',    salesRep: 'Marco', dealValue: 200000],
        [dealStage: 'Closed Won',    salesRep: 'Priya', dealValue: 135000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = lineChartData
}

// ─────────────────────────────────────────────────────────────────────────────
// revenuePerUnit — Revenue per Unit (Sum over Sum Ratio)
// ─────────────────────────────────────────────────────────────────────────────
component('revenuePerUnit') {
    def multiValueData = [
        [product: 'Widget A', quarter: 'Q1', revenue: 45000, quantity: 150],
        [product: 'Widget A', quarter: 'Q2', revenue: 52000, quantity: 173],
        [product: 'Widget A', quarter: 'Q3', revenue: 48000, quantity: 160],
        [product: 'Widget B', quarter: 'Q1', revenue: 78000, quantity: 95],
        [product: 'Widget B', quarter: 'Q2', revenue: 85000, quantity: 104],
        [product: 'Widget B', quarter: 'Q3', revenue: 92000, quantity: 118],
        [product: 'Gadget X', quarter: 'Q1', revenue: 34000, quantity: 210],
        [product: 'Gadget X', quarter: 'Q2', revenue: 38000, quantity: 245],
        [product: 'Gadget X', quarter: 'Q3', revenue: 41000, quantity: 268]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = multiValueData
}

// ─────────────────────────────────────────────────────────────────────────────
// fractionOfTotal — Revenue as Percentage of Grand Total
// ─────────────────────────────────────────────────────────────────────────────
component('fractionOfTotal') {
    def fractionData = [
        [region: 'North America', productLine: 'Software',  revenue: 332000],
        [region: 'North America', productLine: 'Services',  revenue: 140000],
        [region: 'Europe',        productLine: 'Software',  revenue: 290000],
        [region: 'Europe',        productLine: 'Services',  revenue: 125000],
        [region: 'Asia Pacific',  productLine: 'Software',  revenue: 112000],
        [region: 'Asia Pacific',  productLine: 'Services',  revenue: 45000],
        [region: 'Latin America', productLine: 'Software',  revenue: 78000],
        [region: 'Latin America', productLine: 'Services',  revenue: 56000]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = fractionData
}

// ─────────────────────────────────────────────────────────────────────────────
// countUniqueValues — Unique Product Count per Region/Quarter
// ─────────────────────────────────────────────────────────────────────────────
component('countUniqueValues') {
    def countUniqueData = [
        [region: 'North America', quarter: 'Q1', product: 'Widget A'],
        [region: 'North America', quarter: 'Q1', product: 'Widget B'],
        [region: 'North America', quarter: 'Q1', product: 'Widget A'],
        [region: 'North America', quarter: 'Q2', product: 'Gadget X'],
        [region: 'North America', quarter: 'Q2', product: 'Widget A'],
        [region: 'North America', quarter: 'Q2', product: 'Gadget X'],
        [region: 'Europe',        quarter: 'Q1', product: 'Widget B'],
        [region: 'Europe',        quarter: 'Q1', product: 'Widget B'],
        [region: 'Europe',        quarter: 'Q1', product: 'Gadget X'],
        [region: 'Europe',        quarter: 'Q2', product: 'Widget A'],
        [region: 'Europe',        quarter: 'Q2', product: 'Widget B'],
        [region: 'Europe',        quarter: 'Q2', product: 'Gadget X'],
        [region: 'Asia Pacific',  quarter: 'Q1', product: 'Widget A'],
        [region: 'Asia Pacific',  quarter: 'Q1', product: 'Widget A'],
        [region: 'Asia Pacific',  quarter: 'Q2', product: 'Widget B'],
        [region: 'Asia Pacific',  quarter: 'Q2', product: 'Gadget X'],
        [region: 'Asia Pacific',  quarter: 'Q2', product: 'Widget B']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = countUniqueData
}

// ─────────────────────────────────────────────────────────────────────────────
// derivedAttributes — Derived Year from Date
// ─────────────────────────────────────────────────────────────────────────────
component('derivedAttributes') {
    def derivedData = [
        [region: 'West',    revenue: 45000, orderDate: '2023-01-15'],
        [region: 'West',    revenue: 52000, orderDate: '2023-06-20'],
        [region: 'West',    revenue: 67000, orderDate: '2024-03-10'],
        [region: 'Central', revenue: 38000, orderDate: '2023-04-05'],
        [region: 'Central', revenue: 44000, orderDate: '2024-01-22'],
        [region: 'Central', revenue: 56000, orderDate: '2024-09-15'],
        [region: 'East',    revenue: 78000, orderDate: '2023-11-30'],
        [region: 'East',    revenue: 89000, orderDate: '2024-05-18'],
        [region: 'East',    revenue: 95000, orderDate: '2024-12-01']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = derivedData
}

// ─────────────────────────────────────────────────────────────────────────────
// fieldVisibility — All three restriction levels
// Merged from old hiddenAttributes + hiddenFromControls examples
// ─────────────────────────────────────────────────────────────────────────────
component('fieldVisibility') {
    def fieldVisibilityData = [
        [employee_id: 1001, manager_id: 500, department: 'Engineering', employeeName: 'Nora Keane',    salary: 95000,  notes: 'Team lead',    created_at: '2020-03-15'],
        [employee_id: 1002, manager_id: 500, department: 'Engineering', employeeName: 'Marco Vidal',   salary: 102000, notes: 'Senior dev',   created_at: '2019-07-22'],
        [employee_id: 1003, manager_id: 501, department: 'Marketing',   employeeName: 'Priya Sharma',  salary: 78000,  notes: '',             created_at: '2021-01-10'],
        [employee_id: 1004, manager_id: 501, department: 'Marketing',   employeeName: 'Leo Tanaka',    salary: 85000,  notes: 'New hire',     created_at: '2020-11-05'],
        [employee_id: 1005, manager_id: 502, department: 'Sales',       employeeName: 'Clara Jensen',  salary: 72000,  notes: 'Transferred',  created_at: '2022-06-18'],
        [employee_id: 1006, manager_id: 502, department: 'Sales',       employeeName: 'Dmitri Novak',  salary: 88000,  notes: 'Key account',  created_at: '2021-09-01'],
        [employee_id: 1007, manager_id: 500, department: 'Engineering', employeeName: 'Suki Hayashi',  salary: 110000, notes: 'Architect',    created_at: '2018-04-30'],
        [employee_id: 1008, manager_id: 503, department: 'Finance',     employeeName: 'Amara Osei',    salary: 92000,  notes: '',             created_at: '2020-08-12']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = fieldVisibilityData
}

// ─────────────────────────────────────────────────────────────────────────────
// titlesAndSubtotals — 10 rows (2 regions, 5 countries × 2 quarters)
// ─────────────────────────────────────────────────────────────────────────────
component('titlesAndSubtotals') {
    ctx.reportData = [
        [region: 'Europe', country: 'Germany', quarter: 'Q1', net_amount: 48250.4],
        [region: 'Europe', country: 'Germany', quarter: 'Q2', net_amount: 52310.9],
        [region: 'Europe', country: 'France', quarter: 'Q1', net_amount: 31780.25],
        [region: 'Europe', country: 'France', quarter: 'Q2', net_amount: 29940.6],
        [region: 'Europe', country: 'Spain', quarter: 'Q1', net_amount: 18420.75],
        [region: 'Europe', country: 'Spain', quarter: 'Q2', net_amount: 22615.3],
        [region: 'North America', country: 'Canada', quarter: 'Q1', net_amount: 21890.1],
        [region: 'North America', country: 'Canada', quarter: 'Q2', net_amount: 24375.55],
        [region: 'North America', country: 'United States', quarter: 'Q1', net_amount: 67540.8],
        [region: 'North America', country: 'United States', quarter: 'Q2', net_amount: 71205.35]
    ].collect { new LinkedHashMap(it) }
}

// ─────────────────────────────────────────────────────────────────────────────
// salesOverview — 64 rows (4 regions × 4 products × 4 quarters)
// Same data structure as the standalone piv-sales-region-prod-qtr report
// ─────────────────────────────────────────────────────────────────────────────
component('salesOverview') {
    def salesOverviewData = []
    def soRegions = ['North', 'South', 'East', 'West']
    def soProducts = ['Laptop', 'Phone', 'Tablet', 'Monitor']
    def soQuarters = ['Q1', 'Q2', 'Q3', 'Q4']
    def soReps = ['Alice', 'Bob', 'Carol', 'David']
    def soPrices = [Laptop: 1200, Phone: 800, Tablet: 500, Monitor: 350]
    def soRandom = new Random(42)

    soRegions.each { region ->
        soProducts.each { product ->
            soQuarters.each { quarter ->
                def rep = soReps[soRandom.nextInt(soReps.size())]
                def quantity = soRandom.nextInt(20) + 5
                def revenue = soPrices[product] * quantity
                def cost = (revenue * (0.6 + soRandom.nextDouble() * 0.15)).round(2)
                def profit = (revenue - cost).round(2)
                salesOverviewData << new LinkedHashMap([
                    Region: region, Product: product, Quarter: quarter, SalesRep: rep,
                    Quantity: quantity, Revenue: revenue, Cost: cost, Profit: profit
                ])
            }
        }
    }
    ctx.reportData = salesOverviewData
}

log.info("Finished piv-examples data generation.")
