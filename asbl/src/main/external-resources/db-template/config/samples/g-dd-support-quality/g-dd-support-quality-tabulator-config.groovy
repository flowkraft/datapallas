tabulator('tabulator_support_tickets_leaderboard') {
  options {
    layout 'fitColumns'
    autoColumns true
    pagination true
    paginationSize 10
    paginationCounter 'rows'
    autoColumnsDefinitions([
      [
        field: 'avg_resolution_hours',
        title: 'Average resolution, hours'
      ],
      [
        field: 'avg_csat',
        title: 'CSAT'
      ]
    ])
  }
}
