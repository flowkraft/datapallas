/*
 * Tabulator Examples Showcase
 *
 * This Groovy DSL configures Tabulator (https://tabulator.info/): every Tabulator table setting
 * goes in options { } as Tabulator names it, and every column setting in its column { }, with
 * label for the heading the column shows.
 * Use these examples together with the Tabulator docs for the full picture.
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
 *       column { label "Revenue"; field "revenue"; formatter "money" }
 *     }
 *   }
 *
 * And in the data script: ctx.reportData = rows  ← no component block
 *
 * Use named blocks (tabulator('myId') { ... }) ONLY when a single report
 * needs multiple tabulators, charts, or pivot tables together — the
 * "Multi-Component Reports" aggregator pattern described at:
 * https://datapallas.com/docs/bi-analytics/dashboards#multi-component-reports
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
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      columns([[label: "Progress", field: "progress", hozAlign: "right", sorter: "number", width: 100], [label: "Rating", field: "rating", hozAlign: "center", width: 80], [label: "Driver", field: "car", hozAlign: "center", width: 80]])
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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
      hozAlign "right"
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
      sorter "number"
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
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      hozAlign "right"
      sorter "number"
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
      sorter "number"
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
      sorter "number"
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


