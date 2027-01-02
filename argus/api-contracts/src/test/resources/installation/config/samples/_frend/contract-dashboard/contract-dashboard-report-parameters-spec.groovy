// The filters of the report the API contract tests ask (OutsideCalls): between them they say everything a filter can.
reportParameters {
    parameter('country') {
        type         'string'
        label        'Country'
        description  'Only the orders that go there'
        defaultValue ''
        required     false
        control      'select'
        searchable   true
        choices      'SELECT DISTINCT "ShipCountry" FROM "Orders" ORDER BY 1'
    }
    // its choices follow the country
    parameter('city') {
        type         'string'
        control      'select'
        choices      '''SELECT DISTINCT "ShipCity" FROM "Orders"
                        WHERE 1 = 1
                        AND "ShipCountry" = ${country}
                        ORDER BY 1'''
    }
    parameter('size') {
        type         'string'
        control      'radio'
        choices {
            choice 'S', 'Small'
            choice 'L', 'Large'
        }
    }
    parameter('from') {
        type         'date'
        format       'yyyy-MM-dd'
        min          '1996-01-01'
    }
    parameter('to') {
        type         'date'
        min          from
    }
    parameter('freight') {
        type         'decimal'
        min          0
        max          1000
    }
    parameter('code') {
        type         'string'
        maxLength    5
        pattern      '[A-Z]*'
    }
    // nothing but its name and type: what an answer may leave out is missing here
    parameter('bare') {
        type         'string'
    }
}
