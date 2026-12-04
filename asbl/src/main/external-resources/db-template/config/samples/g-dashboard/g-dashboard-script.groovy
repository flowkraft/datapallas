// The dashboard's data, one component('id') { } block per widget: inside the dashboard each
// widget asks for its own data, and only its block runs. Every block asks the Northwind orders,
// narrowed to one ship country when the Country filter names one.

// The Country filter's '-- All --' choice is every country: no value, so query() turns the line
// that filters by it into 1=1. A value goes into the SQL as :country, bound, never pasted in.
def byCountry = [country: params.country == '-- All --' ? null : params.country]

log.info("Dashboard params - country: {}", byCountry.country)

// atomicValues — single query returning all 4 KPI values as columns
component('atomicValues') {
    ctx.reportData = query('''
SELECT
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue,
    COUNT(DISTINCT o.OrderID) AS orders,
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) / COUNT(DISTINCT o.OrderID), 0) AS avgOrderValue,
    COUNT(DISTINCT o.CustomerID) AS customers
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.ShipCountry = :country
''', byCountry)
}

// revenueTrend (Chart — monthly revenue)
component('revenueTrend') {
    ctx.reportData = query('''
SELECT
    STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS month,
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = :country
GROUP BY STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch')
ORDER BY month
''', byCountry)
}

// revenueByCategory (Chart — revenue per product category)
component('revenueByCategory') {
    ctx.reportData = query('''
SELECT
    c.CategoryName AS category,
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 0) AS revenue
FROM "Order Details" od
JOIN Products p ON od.ProductID = p.ProductID
JOIN Categories c ON p.CategoryID = c.CategoryID
JOIN Orders o ON od.OrderID = o.OrderID
WHERE o.ShipCountry = :country
GROUP BY c.CategoryName
ORDER BY revenue DESC
''', byCountry)
}

// topCustomers (Tabulator — top 10 by revenue)
component('topCustomers') {
    ctx.reportData = query('''
SELECT
    cu.CompanyName AS company,
    cu.Country AS country,
    cu.ContactName AS contact,
    COUNT(DISTINCT o.OrderID) AS orders,
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue
FROM Customers cu
JOIN Orders o ON cu.CustomerID = o.CustomerID
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.ShipCountry = :country
GROUP BY cu.CustomerID, cu.CompanyName, cu.Country, cu.ContactName
ORDER BY revenue DESC
LIMIT 10
''', byCountry)
}

// orderExplorer (Pivot Table — orders by country, category, year)
component('orderExplorer') {
    ctx.reportData = query('''
SELECT
    o.ShipCountry AS country,
    c.CategoryName AS category,
    STRFTIME('%Y', o.OrderDate / 1000, 'unixepoch') AS year,
    ROUND(SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)), 2) AS revenue,
    SUM(od.Quantity) AS quantity
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
JOIN Products p ON od.ProductID = p.ProductID
JOIN Categories c ON p.CategoryID = c.CategoryID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = :country
GROUP BY o.ShipCountry, c.CategoryName, STRFTIME('%Y', o.OrderDate / 1000, 'unixepoch')
ORDER BY country, category, year
''', byCountry)
}
