reportParameters {
    parameter('country') {
        type 'string'
        label 'Country'
        defaultValue '-- All --'
        required false
        control 'select'
        choices "SELECT '-- All --' AS ShipCountry UNION ALL SELECT DISTINCT ShipCountry FROM Orders WHERE ShipCountry IS NOT NULL ORDER BY ShipCountry"
    }
}
