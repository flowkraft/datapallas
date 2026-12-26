// A filter nobody has to fill in: "All" is its first choice by itself, and means no value.
reportParameters {
  parameter('country') {
    label 'Country'
    type 'string'
    control 'select'
    choices 'SELECT DISTINCT ShipCountry FROM Orders WHERE ShipCountry IS NOT NULL ORDER BY ShipCountry'
  }
}
