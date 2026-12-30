/*
 * Tabulator Examples Showcase
 *
 * This Groovy DSL configures Tabulator (https://tabulator.info/): every Tabulator table setting
 * goes in options { } as Tabulator names it, and every column setting in its column { }, with
 * label for the heading the column shows.
 * Use these examples together with the Tabulator docs for the full picture.
 *
 * How the cells of a column are written has words of its own, the same a number and a chart take:
 *
 *   format "currency"; currency "EUR"; decimals 0; compact true     ← also number, percent (0.73 is 73%),
 *                                                                     percent100 (73 is 73%), date, boolean, url, ...
 *   highlight([kind: "bars"])                                       ← also scale, above, below
 *
 * and totals true, beside options { }, adds a row with the total of each column that adds up.
 *
 * SAY ONLY WHAT IS DIFFERENT. A column of numbers stands on the right and sorts as numbers by itself, and what
 * format leaves out the column's name says: a revenue is money, a discount_pct a percentage.
 *
 * ⚠️  IMPORTANT — These examples use named blocks as a SHOWCASE CONVENIENCE only
 *
 * ALL examples use tabulator('name') { ... } because they are packed into a
 * SINGLE report file so they can all be previewed in one place. The names keep
 * each example's config and data separate within this one showcase report.
 *
 * In real-world usage, the typical case is ONE tabulator per report.
 * Use the UNNAMED syntax — this is the default and correct starting point:
 *
 *   tabulator {           ← no name, no quotes, no parentheses
 *     options { layout "fitColumns" }
 *     columns {
 *       column { label "Name"; field "name" }
 *       column { label "Revenue"; field "revenue"; format "currency"; currency "EUR" }
 *     }
 *   }
 *
 * And in the data script: ctx.reportData = rows  ← no component block
 *
 * Use named blocks (tabulator('myId') { ... }) ONLY when a single report
 * needs multiple tabulators, charts, or pivot tables together — the
 * "Multi-Component Reports" aggregator pattern described at:
 * https://datapallas.com/docs/bi-analytics/performance-real-time#multi-component-reports
 */

// ═══════════════════════════════════════════════════════════════════════════════
// LAYOUT
// ═══════════════════════════════════════════════════════════════════════════════

// Virtual DOM - Vertical: Tabulator renders its table using a Virtual DOM,
// this means that it only renders the rows you see in the table (plus a few
// above and below the current view).
tabulator('virtualDomVertical') {
  height "311px"
  columns {
    column {
      label "ID"
      field "id"
    }
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
    }
  }
}

// Virtual DOM - Horizontal: For tables with large numbers of columns you can
// use the virtualDomHoz option to enable the horizontal Virtual DOM which will
// improve table rendering performance.
// Note: tabulator.info generates 100 explicit columns via JS loop;
// autoColumns true achieves the same result from the data fields.
// The docs website mock uses explicit columns for proper horizontal virtual scrolling.
tabulator('virtualDomHorizontal') {
  height "311px"
  options {
    renderHorizontal "virtual"
    autoColumns true
  }
}

// Fit To Data: Tables will automatically resize columns to fit the data.
tabulator('fitToData') {
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
    }
  }
}

// Fit To Data and Fill: By setting the layout option to fitDataFill, the table
// will resize the columns to fit their data, and ensure that rows take up the
// full width.
tabulator('fitToDataAndFill') {
  height "311px"
  options {
    layout "fitDataFill"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
    }
    column {
      label "Favourite Color"
      field "col"
    }
  }
}

// Fit To Data and Stretch Last Column: By setting the layout option to
// fitDataStretch, the table will resize the columns to fit their data, and
// stretch the final column to fill remaining width.
tabulator('fitToDataAndStretchLastColumn') {
  height "311px"
  options {
    layout "fitDataStretch"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
    }
    column {
      label "Favourite Color"
      field "col"
    }
  }
}

// Fit Table and Columns to Data: Tables will automatically resize container
// and columns to fit the data.
tabulator('fitTableAndColumnsToData') {
  height "311px"
  options {
    layout "fitDataTable"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
  }
}

// Fit To Width: By setting the layout option to fitColumns, the table will
// resize columns so that they fit perfectly inside the width of the container.
tabulator('fitToWidth') {
  height "311px"
  options {
    layout "fitColumns"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
      widthGrow 2
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
    }
    column {
      label "Favourite Color"
      field "col"
      widthGrow 3
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      widthGrow 2
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
    }
  }
}

// Responsive Layout: By setting the responsiveLayout option to 'hide', the
// table will automatically hide/show columns to prevent exceeding container
// width.
tabulator('responsiveLayout') {
  height "311px"
  options {
    responsiveLayout "hide"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
      responsive 0
    }
    column {
      label "Progress"
      field "progress"
      width 150
    }
    column {
      label "Gender"
      field "gender"
      width 150
      responsive 2
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 150
    }
    column {
      label "Favourite Color"
      field "col"
      width 150
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      width 150
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 150
    }
  }
}

// Responsive Layout Collapsed List: By setting the responsiveLayout option to
// 'collapse', the table will automatically collapse columns that don't fit on
// the table into a list.
tabulator('responsiveLayoutCollapsedList') {
  height "311px"
  options {
    layout "fitDataFill"
    responsiveLayout "collapse"
    rowHeader([formatter: "responsiveCollapse", width: 30, minWidth: 30, hozAlign: "center", resizable: false, headerSort: false])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
      responsive 0
    }
    column {
      label "Progress"
      field "progress"
      width 150
    }
    column {
      label "Gender"
      field "gender"
      width 150
      responsive 2
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 150
    }
    column {
      label "Favourite Color"
      field "col"
      width 150
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      width 150
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 150
    }
  }
}


// Automatic Column Generation: Tabulator can automatically work out the columns
// structure of simple tables by examining the data in the first row.
tabulator('automaticColumnGeneration') {
  options {
    autoColumns true
  }
}

// Resizable Columns: By including the Resize Columns module in your table all
// columns will automatically become resizable.
tabulator('resizableColumns') {
  height "311px"
  options {
    layout "fitColumns"
    resizableColumnFit true
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
      resizable true
    }
    column {
      label "Progress"
      field "progress"
      resizable true
    }
    column {
      label "Gender"
      field "gender"
      resizable true
    }
    column {
      label "Rating"
      field "rating"
      resizable true
    }
    column {
      label "Favourite Color"
      field "col"
      resizable true
    }
  }
}

// Resize Guides: When using guides, when you drag the edge of a column or row,
// a guide is shown that helps you see how big the element will be.
tabulator('resizeGuides') {
  height "311px"
  options {
    resizableRows true
    resizableRowGuide true
    resizableColumnGuide true
    columnDefaults([resizable: true])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
    }
    column {
      label "Favourite Color"
      field "col"
    }
  }
}

// Column Groups: By creating groups in the column definition array, you can
// create multi line headers with groups of columns.
tabulator('columnGroups') {
  options {
    columnHeaderVertAlign "bottom"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 160
    }
    column {
      label "Work Info"
      columns([[label: "Progress", field: "progress", width: 100], [label: "Rating", field: "rating", hozAlign: "center", width: 80], [label: "Driver", field: "car", hozAlign: "center", width: 80]])
    }
    column {
      label "Personal Info"
      columns([[label: "Gender", field: "gender", width: 90], [label: "Favourite Color", field: "col", width: 140], [label: "Date Of Birth", field: "dob", hozAlign: "center", sorter: "date", width: 130]])
    }
  }
}

// Vertical Column Headers: If you are trying to fit a lot of narrow columns on
// your table, you can use the headerVertical property to change text orientation
// to vertical.
tabulator('verticalColumnHeaders') {
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      headerSort false
      headerVertical true
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      editable true
      headerSort false
      headerVertical true
    }
    column {
      label "Gender"
      field "gender"
      headerSort false
      headerVertical true
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      headerSort false
      headerVertical true
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      headerSort false
      headerVertical true
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      headerSort false
      headerVertical true
    }
  }
}

// Row Header: In addition to the column headers, it is possible to add row
// headers to the table using the rowHeader option.
tabulator('rowHeader') {
  height "311px"
  options {
    rowHeader([formatter: "rownum", headerSort: false, hozAlign: "center", resizable: false, frozen: true])
  }
  columns {
    column {
      label "Name"
      field "name"
      headerSort false
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      editable true
      headerSort false
    }
    column {
      label "Gender"
      field "gender"
      headerSort false
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      headerSort false
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      headerSort false
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      headerSort false
    }
  }
}

// Frozen Columns: You can use the frozen property in a columns definition
// object to freeze that column in place during horizontal scrolling.
tabulator('frozenColumns') {
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 250
      frozen true
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      width 200
      editable true
    }
    column {
      label "Gender"
      field "gender"
      width 150
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 200
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      width 150
    }
  }
}

// Frozen Rows: You can use the frozenRows option in the table constructor to
// specify the number of rows you want to freeze at the top.
tabulator('frozenRows') {
  height "311px"
  options {
    frozenRows 1
  }
  columns {
    column {
      label "Name"
      field "name"
      width 250
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      width 200
      editable true
    }
    column {
      label "Gender"
      field "gender"
      width 150
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 200
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      width 150
    }
  }
}


// Nested Data Trees: You can enable tree structures on nested data by setting
// the dataTree option to true in the table constructor.
tabulator('nestedDataTrees') {
  height "311px"
  options {
    dataTree true
    dataTreeStartExpanded true
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
      responsive 0
    }
    column {
      label "Location"
      field "location"
      width 150
    }
    column {
      label "Gender"
      field "gender"
      width 150
      responsive 2
    }
    column {
      label "Favourite Color"
      field "col"
      width 150
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      width 150
    }
  }
}


// Formatters: Tabulator allows you to format your data in a wide variety of
// ways, so your tables can display information in a more graphical and clear
// layout.
// Note: tabulator.info uses JS callbacks (rowFormatter, inline formatter
// functions, cellClick, printIcon) — those cannot be expressed in DSL config.
tabulator('formatters') {
  height "311px"
  options {
    layout "fitColumns"
  }
  // JS-only: rowFormatter callback (highlights rows where col == "blue")
  // JS-only: first column uses formatter:rownum with hozAlign center, width 40
  // JS-only: second column uses a custom printIcon formatter function with cellClick callback
  columns {
    column {
      label "Name"
      field "name"
      width 150
      // JS-only: inline formatter function that highlights names containing "o"
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
      formatterParams([color: ["#00dd00", "orange", "rgb(255,0,0)"]])
      width 100
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      formatterParams([stars: 6])
      hozAlign "center"
      width 120
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      width 50
    }
    column {
      label "Col"
      field "col"
      formatter "color"
      width 50
    }
    column {
      label "Line Wraping"
      field "lorem"
      formatter "textarea"
    }
    // JS-only: last column uses formatter:"buttonCross" with width 30, hozAlign center
  }
}


// Persistent Configuration: Tabulator can store a variety of table setup options
// so that each time a user comes back to the page, the table is laid out just
// as they left it.
tabulator('persistentConfiguration') {
  height "311px"
  options {
    persistence([sort: true, filter: true, columns: true])
    persistenceID "examplePerststance"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}


// Column Calculations: Column calculations can be used to add a row of
// calculated values to the top or bottom of your table to display summary
// information.
tabulator('columnCalculations') {
  options {
    movableColumns true
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
      bottomCalc "avg"
      bottomCalcParams([precision: 3])
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      width 80
      bottomCalc "avg"
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      topCalc "count"
    }
  }
}


// No Column Headers: By setting the headerVisible option to false you can hide
// the column headers and present the table as a simple list.
tabulator('noColumnHeaders') {
  height "311px"
  options {
    headerVisible false
  }
  columns {
    column {
      label "Name"
      field "name"
      width 250
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      width 200
      editable true
    }
    column {
      label "Gender"
      field "gender"
      width 150
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 200
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      width 150
    }
  }
}

// RTL Text Direction: Tabulator supports both 'Right to Left' and 'Left To
// Right' text directions.
tabulator('rtlTextDirection') {
  height "311px"
  options {
    textDirection "rtl"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 250
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      width 200
      editable true
    }
    column {
      label "Gender"
      field "gender"
      width 150
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 200
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      width 150
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// DATA
// ═══════════════════════════════════════════════════════════════════════════════

// Money, Percentages and Totals: how the values of a column are written, a bar behind
// each revenue, a red margin below 20%, and a total under each column that adds up.
tabulator('formattedNumbers') {
  currency "USD"
  totals true
  columns {
    column {
      label "Product"
      field "product"
    }
    column {
      label "Revenue"
      field "revenue"
      format "currency"
      decimals 0
      highlight { kind "bars" }
    }
    column {
      label "Margin"
      field "margin"
      format "percent"
      highlight { kind "below"; value 0.2; color "red" }
      total "avg"
    }
    column {
      label "Visits"
      field "visits"
      compact true
    }
    column {
      label "Last Order"
      field "last_order"
      format "date"
      dateUnit "month"
    }
  }
}

// AJAX Progressive Loading: With progressiveLoad the table asks the server for its rows
// page by page, and adds the next page as the user scrolls down.
tabulator('ajaxProgressiveLoading') {
  height "311px"
  options {
    layout "fitColumns"
    progressiveLoad "scroll"
    placeholder "No Data Set"
  }
  columns {
    column {
      label "Name"
      field "name"
      sorter "string"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
      sorter "string"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
      sorter "string"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      sorter "boolean"
    }
  }
}

// Data Reactivity: With reactiveData a change to the array of rows itself (a row added,
// removed or changed) shows in the table at once.
tabulator('dataReactivity') {
  height "311px"
  options {
    layout "fitColumns"
    reactiveData true
  }
  columns {
    column {
      label "Name"
      field "name"
      sorter "string"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
      sorter "string"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
      sorter "string"
    }
  }
}

// Editable Data: Using the editable setting on each column, you can make a
// user editable table.
tabulator('editableData') {
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
      editor "input"
    }
    column {
      label "Location"
      field "location"
      width 130
      editor "list"
      editorParams([autocomplete: "true", allowEmpty: true, listOnEmpty: true, valuesLookup: true])
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      formatter "progress"
      width 140
      editor true
    }
    column {
      label "Gender"
      field "gender"
      editor "list"
      editorParams([values: [male: "Male", female: "Female", unknown: "Unknown"]])
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 100
      editor true
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      width 140
      // JS-only: editor is a custom dateEditor function using luxon for date parsing
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      editor true
      formatter "tickCross"
    }
  }
}

// Validate User Input: You can set validators on columns to ensure that any
// user input into your editable cells matches your requirements.
tabulator('validateUserInput') {
  height "311px"
  options {
    layout "fitColumns"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 150
      editor "input"
      validator "required"
    }
    column {
      label "Progress"
      field "progress"
      hozAlign "left"
      editor true
      validator(["min:0", "max:100", "numeric"])
    }
    column {
      label "Gender"
      field "gender"
      editor "input"
      validator(["required", "in:male|female"])
    }
    column {
      label "Rating"
      field "rating"
      editor "input"
      hozAlign "center"
      width 100
      validator(["min:0", "max:5", "integer"])
    }
    column {
      label "Favourite Color"
      field "col"
      editor "input"
      validator(["minLength:3", "maxLength:10", "string"])
    }
  }
}


// Filter Data In Header: By setting the headerFilter parameter for a column you
// can add column based filtering directly into your table.
// Note: tabulator.info uses JS functions (minMaxFilterEditor, minMaxFilterFunction,
// headerFilterEmptyCheck) for Progress and Driver columns — those cannot be
// represented in Groovy DSL config.
tabulator('filterDataInHeader') {
  height "311px"
  options {
    layout "fitColumns"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 150
      headerFilter "input"
    }
    column {
      label "Progress"
      field "progress"
      width 150
      formatter "progress"
      // tabulator.info: headerFilter:minMaxFilterEditor (custom JS function)
      // headerFilterFunc:minMaxFilterFunction (custom JS function)
      // headerFilterLiveFilter:false
      // Simplified to built-in "number" filter since JS functions can't be in DSL
      headerFilter "number"
    }
    column {
      label "Gender"
      field "gender"
      editor "list"
      editorParams([values: [male: "Male", female: "Female"], clearable: true])
      headerFilter true
      headerFilterParams([values: [male: "Male", female: "Female", "": ""], clearable: true])
    }
    column {
      label "Rating"
      field "rating"
      editor "star"
      hozAlign "center"
      width 100
      headerFilter "number"
      headerFilterPlaceholder "at least..."
      headerFilterFunc ">="
    }
    column {
      label "Favourite Color"
      field "col"
      editor "input"
      headerFilter "list"
      headerFilterParams([valuesLookup: true, clearable: true])
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
      headerFilter "input"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
      headerFilter "tickCross"
      headerFilterParams([tristate: true])
      // tabulator.info: headerFilterEmptyCheck:function(value){return value === null}
      // JS function — can't be in DSL
    }
  }
}


// Sorters: By default Tabulator will attempt to guess which sorter should be
// applied to a column based on the data contained.
tabulator('sorters') {
  height "311px"
  options {
    layout "fitColumns"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      headerSortTristate true
    }
    column {
      label "Gender"
      field "gender"
      sorter "string"
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
      // JS-only: sorter is a custom function using localeCompare
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      sorter "boolean"
    }
  }
}


// Grouping Data: You can group rows together using the groupBy option. To group
// by a field, set this option to the name of the field.
tabulator('groupingData') {
  height "311px"
  options {
    layout "fitColumns"
    movableRows true
    groupBy "gender"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}


// Pagination: Tabulator allows you to paginate your data. Simply set the
// pagination property to true.
tabulator('pagination') {
  options {
    layout "fitColumns"
    pagination "local"
    paginationSize 6
    paginationSizeSelector([3, 6, 8, 10])
    movableColumns true
    paginationCounter "rows"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}

// Server-Side Pagination: With paginationMode, sortMode and filterMode "remote" the server
// pages, sorts and filters, and the browser gets only the rows of one page.
tabulator('serverSidePagination') {
  options {
    layout "fitColumns"
    pagination true
    paginationMode "remote"
    sortMode "remote"
    filterMode "remote"
    paginationSize 10
    paginationSizeSelector([5, 10, 25, 50])
    paginationCounter "rows"
  }
  columns {
    column {
      label "ID"
      field "id"
      headerFilter true
    }
    column {
      label "Name"
      field "name"
      headerFilter true
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
      headerFilter "list"
      headerFilterParams([values: ["male", "female"]])
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// INTERACTION
// ═══════════════════════════════════════════════════════════════════════════════

// Selectable Rows: Using the selectableRows option, you can allow users to
// select rows in the table via a number of different routes.
tabulator('selectableRows') {
  height "311px"
  options {
    selectableRows true
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
      width 100
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 100
    }
  }
}

// Selectable Rows With Tickbox: By using the rowSelection formatter in the row
// header, you can create a table with rows selectable using a tickbox.
// JS-only: cellClick callback on rowHeader for toggleSelect.
tabulator('selectableRowsWithTickbox') {
  height "311px"
  options {
    rowHeader([headerSort: false, resizable: false, frozen: true, headerHozAlign: "center", hozAlign: "center", formatter: "rowSelection", titleFormatter: "rowSelection"])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
      width 100
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 100
    }
  }
}

// Selectable Cell Range: Using the selectableRange option, you can allow users
// to select a range of cells in the table.
tabulator('selectableCellRange') {
  height "311px"
  options {
    selectableRange true
    selectableRangeColumns true
    selectableRangeRows true
    rowHeader([resizable: false, frozen: true, hozAlign: "center", formatter: "rownum", cssClass: "range-header-col"])
    columnDefaults([headerSort: false, resizable: "header"])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
      width 100
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 100
    }
  }
}

// Selectable Cell Range with Clipboard: By using the selectableRange option,
// along with the clipboard, and edit modules you can create a table that allows
// for bulk copying and pasting.
tabulator('selectableCellRangeWithClipboard') {
  height "311px"
  options {
    selectableRange 1
    selectableRangeColumns true
    selectableRangeRows true
    selectableRangeClearCells true
    editTriggerEvent "dblclick"
    clipboard true
    clipboardCopyStyled false
    clipboardCopyConfig([rowHeaders: false, columnHeaders: false])
    clipboardCopyRowRange "range"
    clipboardPasteParser "range"
    clipboardPasteAction "range"
    rowHeader([resizable: false, frozen: true, width: 40, hozAlign: "center", formatter: "rownum", cssClass: "range-header-col", editor: false])
    columnDefaults([headerSort: false, headerHozAlign: "center", editor: "input", resizable: "header", width: 100])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
      width 100
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      width 100
    }
  }
}

// Spreadsheet: The spreadsheet module will create a standard grid of numbered
// rows and lettered columns. Double click a cell to type in it.
tabulator('spreadsheet') {
  height "311px"
  options {
    spreadsheet true
    spreadsheetRows 10
    spreadsheetColumns 10
    spreadsheetColumnDefinition([editor: "input"])
    spreadsheetData([
      [9937, "", "", 7749, 9816, 4355, 8279],
      [2380, "", 6977, 8896, 4012, 3803, 5408],
      [9180, "", 39, 9445, 3917, "", 18],
      [1924, 8734, 1819, 1838, 2330, 7921, 9219],
      ["", 8665, 5875, 9732, 1926, "", 9743]
    ])
    rowHeader([field: "_id", hozAlign: "center", headerSort: false, frozen: true])
  }
}

// Multisheet Spreadsheet: By using the spreadsheetSheets option, we can pass in
// several sheets, each with a tab at the bottom of the table.
tabulator('multisheetSpreadsheet') {
  height "311px"
  options {
    spreadsheet true
    spreadsheetRows 10
    spreadsheetColumns 10
    spreadsheetColumnDefinition([editor: "input"])
    spreadsheetSheetTabs true
    spreadsheetSheets([
      [title: "First Sheet", key: "first", rows: 20, columns: 20, data: [
        [9937, "", "", 7749, 9816, 4355, 8279],
        [2380, "", 6977, 8896, 4012, 3803, 5408],
        [9180, "", 39, 9445, 3917, "", 18]
      ]],
      [title: "Second Sheet", key: "second", data: [
        ["", 8665, 5875, 9732, 1926],
        [7040, 4861, 2988, 5584, 2344]
      ]],
      [title: "Third Sheet", key: "third", rows: 5, columns: 5, data: [
        [6359, "", 2580],
        [7278, 6971, 2232]
      ]]
    ])
    rowHeader([field: "_id", hozAlign: "center", headerSort: false, frozen: true])
  }
}

// Spreadsheet with Clipboard: By using the spreadsheet option, along with the
// clipboard, and edit modules you can create a fully functional spreadsheet.
tabulator('spreadsheetWithClipboard') {
  height "311px"
  options {
    spreadsheet true
    spreadsheetRows 50
    spreadsheetColumns 50
    spreadsheetColumnDefinition([editor: "input", resizable: "header"])
    spreadsheetSheetTabs true
    spreadsheetSheets([
      [title: "First Sheet", key: "first", rows: 20, columns: 20, data: [
        [9937, "", "", 7749, 9816, 4355, 8279],
        [2380, "", 6977, 8896, 4012, 3803, 5408],
        [9180, "", 39, 9445, 3917, "", 18]
      ]],
      [title: "Second Sheet", key: "second", data: [
        ["", 8665, 5875, 9732, 1926],
        [7040, 4861, 2988, 5584, 2344]
      ]],
      [title: "Third Sheet", key: "third", rows: 5, columns: 5, data: [
        [6359, "", 2580],
        [7278, 6971, 2232]
      ]]
    ])
    rowHeader([field: "_id", hozAlign: "center", headerSort: false, frozen: true])
    editTriggerEvent "dblclick"
    selectableRange 1
    selectableRangeColumns true
    selectableRangeRows true
    selectableRangeClearCells true
    clipboard true
    clipboardCopyStyled false
    clipboardCopyConfig([rowHeaders: false, columnHeaders: false])
    clipboardCopyRowRange "range"
    clipboardPasteParser "range"
    clipboardPasteAction "range"
  }
}

// Movable Rows: Using the movableRows property you can allow the user to move
// rows around the table by clicking and dragging.
tabulator('movableRows') {
  height "311px"
  options {
    movableRows true
    rowHeader([headerSort: false, resizable: false, minWidth: 30, width: 30, rowHandle: true, formatter: "handle"])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      formatterParams([stars: 6])
      hozAlign "center"
      width 120
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}

// Movable Rows With Row Groups: By using the groupValues property to define a
// series of groups, you can create a table that allows users to drag rows
// between groups.
tabulator('movableRowsWithGroups') {
  height "311px"
  options {
    movableRows true
    rowHeader([headerSort: false, resizable: false, minWidth: 30, width: 30, rowHandle: true, formatter: "handle"])
    groupBy "col"
    groupValues([["green", "blue", "purple"]])
  }
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      formatterParams([stars: 6])
      hozAlign "center"
      width 120
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}

// Movable Rows Between Tables: movableRowsConnectedTables names the table that takes
// the rows dragged out of this one, as a CSS selector: ".tabulator" inside its element.
tabulator('movableRowsBetweenTables') {
  height "311px"
  options {
    layout "fitColumns"
    movableRows true
    movableRowsConnectedTables "#receiver .tabulator"
    movableRowsSender "delete"
    placeholder "All Rows Moved"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
  }
}

// The table that receives them: <rb-tabulator id="receiver" component-id="movableRowsBetweenTablesReceiver">.
tabulator('movableRowsBetweenTablesReceiver') {
  height "311px"
  options {
    layout "fitColumns"
    movableRowsReceiver "add"
    placeholder "Drag Rows Here"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
  }
}

// Movable Rows Between Elements: movableRowsConnectedElements names an element of the page
// that takes the rows. The page says what a drop does: the table's "movableRowsElementDrop" event.
tabulator('movableRowsBetweenElements') {
  height "311px"
  options {
    layout "fitColumns"
    movableRows true
    movableRowsConnectedElements "#drop-element"
  }
  columns {
    column {
      label "Name"
      field "name"
    }
  }
}

// Clipboard: Using the clipboard option, you can allow users to copy and paste
// from and to the table.
tabulator('clipboard') {
  height "311px"
  options {
    clipboard true
    clipboardPasteAction "replace"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
    }
    column {
      label "Progress"
      field "progress"
      width 100
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      width 80
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      hozAlign "center"
      sorter "date"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      formatter "tickCross"
    }
  }
}

// Interaction History: By setting the history option to true, you can make the
// table keep the edits of the user, to undo and redo them.
tabulator('interactionHistory') {
  height "311px"
  options {
    layout "fitColumns"
    history true
  }
  columns {
    column {
      label "Name"
      field "name"
      width 200
      editor "input"
    }
    column {
      label "Progress"
      field "progress"
      editor "input"
    }
    column {
      label "Gender"
      field "gender"
      editor "input"
    }
    column {
      label "Rating"
      field "rating"
      hozAlign "center"
      width 100
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      hozAlign "center"
      sorter "boolean"
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADVANCED
// ═══════════════════════════════════════════════════════════════════════════════

// Localization: You can localize the content of your tables to meet the needs
// of your users: langs has the headings and the page buttons in each language.
tabulator('localization') {
  height "311px"
  options {
    layout "fitColumns"
    pagination true
    paginationSize 5
    langs(["fr-fr": [columns: [name: "Nom", progress: "Progression", gender: "Genre", rating: "Évaluation", col: "Couleur", dob: "Date de Naissance"], pagination: [first: "Premier", first_title: "Première Page", last: "Dernier", last_title: "Dernière Page", prev: "Précédent", prev_title: "Page Précédente", next: "Suivant", next_title: "Page Suivante", all: "Toute"]], "de-de": [columns: [name: "Name", progress: "Fortschritt", gender: "Geschlecht", rating: "Bewertung", col: "Farbe", dob: "Geburtsdatum"], pagination: [first: "Erste", first_title: "Erste Seite", last: "Letzte", last_title: "Letzte Seite", prev: "Vorige", prev_title: "Vorige Seite", next: "Nächste", next_title: "Nächste Seite", all: "Alle"]]])
  }
  columns {
    column {
      label "Name"
      field "name"
    }
    column {
      label "Progress"
      field "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
    }
    column {
      label "Favourite Color"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// THEMING
// theme in options { } gives a table one of the looks of Tabulator.
// ═══════════════════════════════════════════════════════════════════════════════

// Default: without a theme a table takes the colors and the font of its page.
tabulator('themeDefault') {
  height "311px"
  options {
    layout "fitColumns"
  }
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Simple
tabulator('themeSimple') {
  options {
    theme "simple"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Midnight
tabulator('themeMidnight') {
  options {
    theme "midnight"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Modern
tabulator('themeModern') {
  options {
    theme "modern"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Site Dark
tabulator('themeSiteDark') {
  options {
    theme "site-dark"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Bootstrap 3
tabulator('themeBootstrap3') {
  options {
    theme "bootstrap3"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Bootstrap 4
tabulator('themeBootstrap4') {
  options {
    theme "bootstrap4"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Bootstrap 5
tabulator('themeBootstrap5') {
  options {
    theme "bootstrap5"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Semantic UI
tabulator('themeSemanticUi') {
  options {
    theme "semanticui"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Bulma
tabulator('themeBulma') {
  options {
    theme "bulma"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}

// Materialize
tabulator('themeMaterialize') {
  options {
    theme "materialize"
    layout "fitColumns"
  }
  height "311px"
  columns {
    column {
      label "Name"
      field "name"
      width 150
    }
    column {
      label "Progress"
      field "progress"
      formatter "progress"
    }
    column {
      label "Gender"
      field "gender"
    }
    column {
      label "Rating"
      field "rating"
      formatter "star"
      hozAlign "center"
    }
    column {
      label "Colour"
      field "col"
    }
    column {
      label "Date Of Birth"
      field "dob"
      sorter "date"
      hozAlign "center"
    }
    column {
      label "Driver"
      field "car"
      formatter "tickCross"
      hozAlign "center"
    }
  }
}
