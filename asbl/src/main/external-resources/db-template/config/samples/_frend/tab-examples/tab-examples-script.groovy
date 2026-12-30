/*
 * Tabulator Examples - Sample Data Generator
 *
 * This script provides IN-MEMORY SAMPLE DATA for the tabulator examples.
 * Each named dataset is crafted to properly demonstrate the specific
 * tabulator feature it accompanies. Data shape, volume, and values
 * are chosen to make the example visually meaningful.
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

log.info("Starting tab-examples data generation...")

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED BASE DATASETS
// These are lightweight in-memory arrays reused by many examples.
// They stay outside the guards because creating them is trivial.
// In a real script with database queries, each query would be inside its guard.
// ═══════════════════════════════════════════════════════════════════════════════

// Core 5 — reused across many examples
def fillData = [
    [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
    [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
    [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
    [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
    [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true]
].collect { new LinkedHashMap(it) }

// Core 5 + 1
def resizeGuidesData = [
    [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
    [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
    [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
    [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
    [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true],
    [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, col: 'purple', dob: '1988-07-09', car: true]
].collect { new LinkedHashMap(it) }

// Extended 7
def fitToWidthData = [
    [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
    [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
    [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
    [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
    [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true],
    [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, col: 'purple', dob: '1988-07-09', car: true],
    [name: 'Suki Hayashi', progress: 76, gender: 'female', rating: 3, col: 'cyan', dob: '1995-01-18', car: false]
].collect { new LinkedHashMap(it) }

// Small 3 — first 3 of fillData
def smallTableData = [
    [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
    [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
    [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true]
].collect { new LinkedHashMap(it) }

// ═══════════════════════════════════════════════════════════════════════════════
// LAYOUT
// ═══════════════════════════════════════════════════════════════════════════════

// #1 Virtual DOM — Vertical — 200 rows, deterministic
component('virtualDomVertical') {
    def virtualDomNames = [
        'Nora Keane', 'Marco Vidal', 'Priya Sharma', 'Leo Tanaka', 'Clara Jensen',
        'Dmitri Novak', 'Suki Hayashi', 'Amara Osei', 'Rhys Keller', 'Isla Fernandez',
        'Tomás Reyes', 'Nina Petrova', 'Kai Lindgren', 'Mina Zhao', 'Ezra Bloom',
        'Yara Hadid', 'Finn Callahan', 'Zuri Mbeki', 'Owen Sinclair', 'Lena Kowalski'
    ]
    def virtualDomGenders = ['male', 'female']
    def virtualDomColors = ['teal', 'orange', 'green', 'blue', 'red', 'purple', 'cyan', 'pink', 'brown', 'yellow']
    def virtualDomVerticalData = (0..199).collect { i ->
        new LinkedHashMap([
            id: i + 1,
            name: virtualDomNames[i % virtualDomNames.size()],
            progress: (i * 7 + 13) % 101,
            gender: virtualDomGenders[i % 2],
            rating: 1 + (i % 5),
            col: virtualDomColors[i % virtualDomColors.size()],
            dob: "${1960 + (i % 50)}-${String.format('%02d', 1 + (i % 12))}-${String.format('%02d', 1 + (i % 28))}"
        ])
    }
    ctx.reportData = virtualDomVerticalData
}

// #2 Virtual DOM — Horizontal — 10 rows × 100 columns
component('virtualDomHorizontal') {
    def virtualDomHorizontalData = (1..10).collect {
        def row = new LinkedHashMap()
        for (int c = 1; c <= 100; c++) {
            row.put("a${c}" as String, Math.round(Math.random() * 1000) / 1000.0)
        }
        row
    }
    ctx.reportData = virtualDomHorizontalData
}

// #3 Fit to Data
component('fitToData') {
    ctx.reportData = fillData
}

// #4 Fit to Data and Fill
component('fitToDataAndFill') {
    ctx.reportData = fillData
}

// #5 Fit to Data and Stretch Last Column
component('fitToDataAndStretchLastColumn') {
    ctx.reportData = fillData
}

// #6 Fit Table and Columns to Data
component('fitTableAndColumnsToData') {
    ctx.reportData = fillData
}

// #7 Fit to Width
component('fitToWidth') {
    ctx.reportData = fitToWidthData
}

// #8 Responsive Layout
component('responsiveLayout') {
    ctx.reportData = fitToWidthData
}

// #9 Responsive Layout — Collapsed List
component('responsiveLayoutCollapsedList') {
    ctx.reportData = fillData
}

// #10 Automatic Column Generation — autoColumns true (NO car field)
component('automaticColumnGeneration') {
    def autoColumnsData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14'],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28'],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03'],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17'],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = autoColumnsData
}

// #11 Resizable Columns
component('resizableColumns') {
    ctx.reportData = fillData
}

// #12 Resize Guides
component('resizeGuides') {
    ctx.reportData = resizeGuidesData
}

// #13 Column Groups
component('columnGroups') {
    def columnGroupsData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = columnGroupsData
}

// #14 Vertical Column Headers
component('verticalColumnHeaders') {
    ctx.reportData = fillData
}

// #15 Row Header
component('rowHeader') {
    ctx.reportData = resizeGuidesData
}

// #16 Pinned Columns
component('frozenColumns') {
    ctx.reportData = fitToWidthData
}

// #17 Frozen Rows — 13 rows: 1 frozen totals row + 12 data rows
component('frozenRows') {
    def frozenRowsData = [
        [name: '*** TOTALS ***', progress: 50, gender: '', rating: 3, dob: '', car: false],
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, dob: '2003-04-22', car: true],
        [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, dob: '1988-07-09', car: true],
        [name: 'Suki Hayashi', progress: 76, gender: 'female', rating: 3, dob: '1995-01-18', car: false],
        [name: 'Amara Osei', progress: 83, gender: 'female', rating: 5, dob: '2001-08-25', car: false],
        [name: 'Rhys Keller', progress: 29, gender: 'male', rating: 1, dob: '1993-03-06', car: true],
        [name: 'Isla Fernandez', progress: 61, gender: 'female', rating: 3, dob: '2006-10-12', car: false],
        [name: 'Tomás Reyes', progress: 72, gender: 'male', rating: 2, dob: '1970-05-30', car: true],
        [name: 'Nina Petrova', progress: 95, gender: 'female', rating: 4, dob: '1980-12-01', car: false]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = frozenRowsData
}

// #18 Tree View — hierarchical data with _children
component('nestedDataTrees') {
    def treeData = [
        new LinkedHashMap([name: 'Nora Keane', location: 'Ireland', gender: 'female', col: 'teal', dob: '1991-06-14', _children: [
            new LinkedHashMap([name: 'Marco Vidal', location: 'Spain', gender: 'male', col: 'orange', dob: '1984-02-28']),
            new LinkedHashMap([name: 'Priya Sharma', location: 'India', gender: 'female', col: 'green', dob: '1997-11-03']),
            new LinkedHashMap([name: 'Leo Tanaka', location: 'Japan', gender: 'male', col: 'blue', dob: '1978-09-17', _children: [
                new LinkedHashMap([name: 'Clara Jensen', location: 'Denmark', gender: 'female', col: 'red', dob: '2003-04-22']),
                new LinkedHashMap([name: 'Dmitri Novak', location: 'Czech Republic', gender: 'male', col: 'purple', dob: '1988-07-09'])
            ]])
        ]]),
        new LinkedHashMap([name: 'Suki Hayashi', location: 'Japan', gender: 'female', col: 'cyan', dob: '1995-01-18', _children: [
            new LinkedHashMap([name: 'Amara Osei', location: 'Ghana', gender: 'female', col: 'pink', dob: '2001-08-25']),
            new LinkedHashMap([name: 'Rhys Keller', location: 'Switzerland', gender: 'male', col: 'brown', dob: '1993-03-06'])
        ]]),
        new LinkedHashMap([name: 'Isla Fernandez', location: 'Argentina', gender: 'female', col: 'yellow', dob: '2006-10-12'])
    ]
    ctx.reportData = treeData
}

// #19 Formatters — 7 rows with English business sentences
component('formatters') {
    def formattersData = [
        [name: 'Nora Keane', progress: 18, rating: 3, car: true, col: 'teal', lorem: 'Data tables power modern business intelligence dashboards.'],
        [name: 'Marco Vidal', progress: 67, rating: 1, car: false, col: 'orange', lorem: 'Real-time updates keep stakeholders aligned on key metrics.'],
        [name: 'Priya Sharma', progress: 44, rating: 4, car: true, col: 'green', lorem: 'Automated report distribution saves hours of manual effort.'],
        [name: 'Leo Tanaka', progress: 89, rating: 2, car: false, col: 'blue', lorem: 'Configurable layouts adapt to different screen sizes seamlessly.'],
        [name: 'Clara Jensen', progress: 31, rating: 5, car: true, col: 'red', lorem: 'Scheduled jobs ensure reports reach recipients on time.'],
        [name: 'Dmitri Novak', progress: 52, rating: 4, car: true, col: 'purple', lorem: 'Interactive filters let users drill into the data they need.'],
        [name: 'Suki Hayashi', progress: 76, rating: 3, car: false, col: 'cyan', lorem: 'Export options cover PDF, Excel, CSV, and HTML formats.']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = formattersData
}

// #20 Saved Layout
component('persistentConfiguration') {
    ctx.reportData = resizeGuidesData
}

// #21 Column Calculations
component('columnCalculations') {
    def columnCalcData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = columnCalcData
}

// #22 No Column Headers
component('noColumnHeaders') {
    ctx.reportData = resizeGuidesData
}

// #23 RTL Text Direction — Arabic names
component('rtlTextDirection') {
    def rtlData = [
        [name: 'طارق نصر', progress: 41, gender: 'male', rating: 3, dob: '1987-05-18', car: true],
        [name: 'ليلى حمدان', progress: 23, gender: 'female', rating: 5, dob: '1999-10-02', car: false],
        [name: 'عمر فارس', progress: 58, gender: 'male', rating: 2, dob: '1974-08-21', car: true],
        [name: 'نور خليل', progress: 14, gender: 'female', rating: 4, dob: '2007-03-15', car: false],
        [name: 'سامي رشيد', progress: 70, gender: 'male', rating: 1, dob: '1966-12-07', car: true]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = rtlData
}

// ═══════════════════════════════════════════════════════════════════════════════
// DATA
// ═══════════════════════════════════════════════════════════════════════════════


// Money, Percentages and Totals — amounts, shares, large counts and dates
component('formattedNumbers') {
    ctx.reportData = [
        [product: 'Laptop', revenue: 184200.5, margin: 0.31, visits: 48210, last_order: '2026-11-18'],
        [product: 'Monitor', revenue: 96750, margin: 0.24, visits: 27340, last_order: '2026-10-02'],
        [product: 'Headset', revenue: 41380.75, margin: 0.17, visits: 61875, last_order: '2026-11-27'],
        [product: 'Keyboard', revenue: 23990.2, margin: 0.38, visits: 15460, last_order: '2026-09-14'],
        [product: 'Webcam', revenue: 12460, margin: 0.12, visits: 9820, last_order: '2026-08-30']
    ].collect { new LinkedHashMap(it) }
}

// #24 AJAX Progressive Loading — 40 rows, read page by page
component('ajaxProgressiveLoading') {
    def progressiveNames = [
        'Kai Lindgren', 'Mina Zhao', 'Ezra Bloom', 'Yara Hadid', 'Finn Callahan',
        'Zuri Mbeki', 'Owen Sinclair', 'Lena Kowalski', 'Dante Moretti', 'Reva Joshi'
    ]
    def progressiveColors = ['teal', 'orange', 'green', 'blue', 'red', 'purple', 'cyan', 'pink', 'brown', 'yellow']
    ctx.reportData = (0..39).collect { i ->
        new LinkedHashMap([
            name: progressiveNames[i % progressiveNames.size()],
            progress: (i * 11 + 5) % 101,
            gender: ['male', 'female'][i % 2],
            rating: 1 + (i % 5),
            col: progressiveColors[i % progressiveColors.size()],
            dob: "${1970 + (i % 40)}-${String.format('%02d', 1 + (i % 12))}-${String.format('%02d', 1 + (i % 28))}",
            car: i % 3 != 0
        ])
    }
}

// #25 Data Reactivity
component('dataReactivity') {
    ctx.reportData = fillData
}

// #26 Inline Editing — 5 rows with location field
component('editableData') {
    def editableData = [
        [name: 'Nora Keane', location: 'Ireland', progress: 18, gender: 'female', rating: 3, dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', location: 'Spain', progress: 67, gender: 'male', rating: 1, dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', location: 'India', progress: 44, gender: 'female', rating: 4, dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', location: 'Japan', progress: 89, gender: 'male', rating: 2, dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', location: 'Denmark', progress: 31, gender: 'female', rating: 5, dob: '2003-04-22', car: true]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = editableData
}

// #27 Validate User Input — 5 rows, no dob/car
component('validateUserInput') {
    def validateData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal'],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange'],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green'],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue'],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red']
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = validateData
}

// #28 Filter Data in Header — 10 rows
component('filterDataInHeader') {
    def filterData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true],
        [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, col: 'purple', dob: '1988-07-09', car: true],
        [name: 'Suki Hayashi', progress: 76, gender: 'female', rating: 3, col: 'cyan', dob: '1995-01-18', car: false],
        [name: 'Amara Osei', progress: 83, gender: 'female', rating: 5, col: 'pink', dob: '2001-08-25', car: false],
        [name: 'Rhys Keller', progress: 29, gender: 'male', rating: 1, col: 'brown', dob: '1993-03-06', car: true],
        [name: 'Isla Fernandez', progress: 61, gender: 'female', rating: 3, col: 'yellow', dob: '2006-10-12', car: false]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = filterData
}

// #29 Sorters — 8 rows, deliberately unordered to showcase sorting
component('sorters') {
    def sortersData = [
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
        [name: 'Amara Osei', progress: 83, gender: 'female', rating: 5, col: 'pink', dob: '2001-08-25', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
        [name: 'Rhys Keller', progress: 29, gender: 'male', rating: 1, col: 'brown', dob: '1993-03-06', car: true],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true],
        [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, col: 'purple', dob: '1988-07-09', car: true]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = sortersData
}

// #30 Grouping Data — 10 rows
component('groupingData') {
    def groupingData = [
        [name: 'Nora Keane', progress: 18, gender: 'female', rating: 3, col: 'teal', dob: '1991-06-14', car: true],
        [name: 'Marco Vidal', progress: 67, gender: 'male', rating: 1, col: 'orange', dob: '1984-02-28', car: false],
        [name: 'Priya Sharma', progress: 44, gender: 'female', rating: 4, col: 'green', dob: '1997-11-03', car: true],
        [name: 'Leo Tanaka', progress: 89, gender: 'male', rating: 2, col: 'blue', dob: '1978-09-17', car: false],
        [name: 'Clara Jensen', progress: 31, gender: 'female', rating: 5, col: 'red', dob: '2003-04-22', car: true],
        [name: 'Dmitri Novak', progress: 52, gender: 'male', rating: 4, col: 'purple', dob: '1988-07-09', car: true],
        [name: 'Suki Hayashi', progress: 76, gender: 'female', rating: 3, col: 'cyan', dob: '1995-01-18', car: false],
        [name: 'Amara Osei', progress: 83, gender: 'female', rating: 5, col: 'pink', dob: '2001-08-25', car: false],
        [name: 'Rhys Keller', progress: 29, gender: 'male', rating: 1, col: 'brown', dob: '1993-03-06', car: true],
        [name: 'Isla Fernandez', progress: 61, gender: 'female', rating: 3, col: 'yellow', dob: '2006-10-12', car: false]
    ].collect { new LinkedHashMap(it) }
    ctx.reportData = groupingData
}

// #31 Pagination — 50 rows, deterministic
component('pagination') {
    def paginationNames = [
        'Nora Keane', 'Marco Vidal', 'Priya Sharma', 'Leo Tanaka', 'Clara Jensen',
        'Dmitri Novak', 'Suki Hayashi', 'Amara Osei', 'Rhys Keller', 'Isla Fernandez',
        'Tomás Reyes', 'Nina Petrova', 'Kai Lindgren', 'Mina Zhao', 'Ezra Bloom',
        'Yara Hadid', 'Finn Callahan', 'Zuri Mbeki', 'Owen Sinclair', 'Lena Kowalski',
        'Dante Moretti', 'Reva Joshi', 'Kieran Byrne', 'Mei-Lin Chow', 'Anika Strand'
    ]
    def paginationColors = ['teal', 'orange', 'green', 'blue', 'red', 'purple', 'cyan', 'pink', 'brown', 'yellow']
    def paginationGenders = ['male', 'female']
    def paginationData = (0..49).collect { i ->
        new LinkedHashMap([
            name: paginationNames[i % paginationNames.size()],
            progress: (i * 7 + 3) % 101,
            gender: paginationGenders[i % 2],
            rating: 1 + (i % 5),
            col: paginationColors[i % paginationColors.size()],
            dob: "${1970 + (i % 40)}-${String.format('%02d', 1 + (i % 12))}-${String.format('%02d', 1 + (i % 28))}",
            car: i % 3 != 0
        ])
    }
    ctx.reportData = paginationData
}

// Server-Side Pagination — 500 rows, of which the browser gets one page at a time
component('serverSidePagination') {
    def serverSideNames = [
        'Nora Keane', 'Marco Vidal', 'Priya Sharma', 'Leo Tanaka', 'Clara Jensen',
        'Dmitri Novak', 'Suki Hayashi', 'Amara Osei', 'Rhys Keller', 'Isla Fernandez',
        'Tomás Reyes', 'Nina Petrova', 'Kai Lindgren', 'Mina Zhao', 'Ezra Bloom',
        'Yara Hadid', 'Finn Callahan', 'Zuri Mbeki', 'Owen Sinclair', 'Lena Kowalski',
        'Dante Moretti', 'Reva Joshi', 'Kieran Byrne', 'Mei-Lin Chow', 'Anika Strand'
    ]
    def serverSideColors = ['teal', 'orange', 'green', 'blue', 'red', 'purple', 'cyan', 'pink', 'brown', 'yellow']
    ctx.reportData = (0..499).collect { i ->
        new LinkedHashMap([
            id: i + 1,
            name: serverSideNames[i % serverSideNames.size()],
            progress: (i * 7 + 3) % 101,
            gender: ['male', 'female'][i % 2],
            rating: 1 + (i % 5),
            col: serverSideColors[i % serverSideColors.size()],
            dob: "${1970 + (i % 40)}-${String.format('%02d', 1 + (i % 12))}-${String.format('%02d', 1 + (i % 28))}"
        ])
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// INTERACTION
// ═══════════════════════════════════════════════════════════════════════════════

// #32 Selectable Rows
component('selectableRows') {
    ctx.reportData = fillData
}

// #33 Selectable Rows With Tickbox
component('selectableRowsWithTickbox') {
    ctx.reportData = smallTableData
}

// #34 Selectable Cell Range
component('selectableCellRange') {
    ctx.reportData = fillData
}

// #35 Selectable Cell Range with Clipboard
component('selectableCellRangeWithClipboard') {
    ctx.reportData = smallTableData
}

// #36 Spreadsheet, #37 Multisheet Spreadsheet, #38 Spreadsheet with Clipboard: their cells are in the
// configuration (spreadsheetData, spreadsheetSheets)

// #39 Movable Rows
component('movableRows') {
    ctx.reportData = resizeGuidesData
}

// #40 Movable Rows With Groups
component('movableRowsWithGroups') {
    ctx.reportData = resizeGuidesData
}

// #41 Movable Rows Between Tables: the rows start in the first table, the second has none
component('movableRowsBetweenTables') {
    ctx.reportData = fillData
}
component('movableRowsBetweenTablesReceiver') {
    ctx.reportData = []
}

// #42 Movable Rows Between Elements
component('movableRowsBetweenElements') {
    ctx.reportData = fillData
}

// #43 Clipboard
component('clipboard') {
    ctx.reportData = fillData
}

// #44 Interaction History
component('interactionHistory') {
    ctx.reportData = fillData
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADVANCED
// ═══════════════════════════════════════════════════════════════════════════════

// #45 Localization — 15 rows, 5 to a page, so that the page buttons show their language too
component('localization') {
    ctx.reportData = [
        [name: 'Anke Bergmann', progress: 48, gender: 'female', rating: 3, col: 'teal', dob: '1981-04-19'],
        [name: 'Stefan Voigt', progress: 35, gender: 'male', rating: 4, col: 'orange', dob: '1993-09-02'],
        [name: 'Petra Hartmann', progress: 62, gender: 'female', rating: 2, col: 'green', dob: '1968-01-28'],
        [name: 'Uwe Brandt', progress: 21, gender: 'male', rating: 5, col: 'blue', dob: '1999-07-11'],
        [name: 'Kirsten Lange', progress: 57, gender: 'female', rating: 1, col: 'red', dob: '1965-06-30'],
        [name: 'Rolf Seidel', progress: 43, gender: 'male', rating: 3, col: 'purple', dob: '1987-03-14'],
        [name: 'Gisela Neumann', progress: 54, gender: 'female', rating: 4, col: 'cyan', dob: '1974-10-22'],
        [name: 'Thorsten Krug', progress: 19, gender: 'male', rating: 2, col: 'pink', dob: '2002-12-05'],
        [name: 'Heidi Dietrich', progress: 71, gender: 'female', rating: 5, col: 'brown', dob: '1979-08-17'],
        [name: 'Volker Hahn', progress: 33, gender: 'male', rating: 1, col: 'yellow', dob: '1990-02-09'],
        [name: 'Silke Ritter', progress: 66, gender: 'female', rating: 3, col: 'teal', dob: '1963-11-03'],
        [name: 'Norbert Busch', progress: 44, gender: 'male', rating: 4, col: 'orange', dob: '1985-05-26'],
        [name: 'Marlene Frank', progress: 58, gender: 'female', rating: 2, col: 'green', dob: '1971-08-14'],
        [name: 'Karsten Engel', progress: 27, gender: 'male', rating: 5, col: 'blue', dob: '1996-01-07'],
        [name: 'Birgit Lorenz', progress: 50, gender: 'female', rating: 3, col: 'red', dob: '1977-11-29']
    ].collect { new LinkedHashMap(it) }
}

// ═══════════════════════════════════════════════════════════════════════════════
// THEMING
// ═══════════════════════════════════════════════════════════════════════════════

['themeDefault', 'themeSimple', 'themeMidnight', 'themeModern', 'themeSiteDark', 'themeBootstrap3', 'themeBootstrap4',
 'themeBootstrap5', 'themeSemanticUi', 'themeBulma', 'themeMaterialize'].each { theme ->
    component(theme) {
        ctx.reportData = fillData
    }
}

log.info("Finished tab-examples data generation.")
