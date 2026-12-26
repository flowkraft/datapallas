// The dashboard's data, one component('id') { } block per widget: inside the dashboard each
// widget asks for its own data, and only its block runs. Every block asks the Northwind orders,
// narrowed to one ship country when the Country filter names one.
//
// :country is the filter's value. It reaches the database as a parameter, never pasted into the SQL,
// and with no country chosen its line is switched off: that is why it stands on a line of its own.
//
// The numbers come as they are. How they are written (currency, decimals) is said where they are shown.

// atomicValues (the four numbers at the top: one question, a column for each of them)
component('atomicValues') {
    ctx.reportData = query('''
SELECT
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) AS revenue,
    COUNT(DISTINCT o.OrderID) AS orders,
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) / COUNT(DISTINCT o.OrderID) AS avgOrderValue,
    COUNT(DISTINCT o.CustomerID) AS customers
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.ShipCountry = :country
''')
}

// revenueTrend (chart: revenue per month)
component('revenueTrend') {
    ctx.reportData = query('''
SELECT
    STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch') AS month,
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) AS revenue
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = :country
GROUP BY STRFTIME('%Y-%m', o.OrderDate / 1000, 'unixepoch')
ORDER BY month
''')
}

// revenueByCategory (chart: revenue per product category)
component('revenueByCategory') {
    ctx.reportData = query('''
SELECT
    c.CategoryName AS category,
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) AS revenue
FROM "Order Details" od
JOIN Products p ON od.ProductID = p.ProductID
JOIN Categories c ON p.CategoryID = c.CategoryID
JOIN Orders o ON od.OrderID = o.OrderID
WHERE o.ShipCountry = :country
GROUP BY c.CategoryName
ORDER BY revenue DESC
''')
}

// topCustomers (table: the ten with the most revenue)
component('topCustomers') {
    ctx.reportData = query('''
SELECT
    cu.CompanyName AS company,
    cu.Country AS country,
    cu.ContactName AS contact,
    COUNT(DISTINCT o.OrderID) AS orders,
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) AS revenue
FROM Customers cu
JOIN Orders o ON cu.CustomerID = o.CustomerID
JOIN "Order Details" od ON o.OrderID = od.OrderID
WHERE o.ShipCountry = :country
GROUP BY cu.CustomerID, cu.CompanyName, cu.Country, cu.ContactName
ORDER BY revenue DESC
LIMIT 10
''')
}

// orderExplorer (pivot table: revenue and quantity by country, category and year)
component('orderExplorer') {
    ctx.reportData = query('''
SELECT
    o.ShipCountry AS country,
    c.CategoryName AS category,
    STRFTIME('%Y', o.OrderDate / 1000, 'unixepoch') AS year,
    SUM(od.UnitPrice * od.Quantity * (1 - od.Discount)) AS revenue,
    SUM(od.Quantity) AS quantity
FROM Orders o
JOIN "Order Details" od ON o.OrderID = od.OrderID
JOIN Products p ON od.ProductID = p.ProductID
JOIN Categories c ON p.CategoryID = c.CategoryID
WHERE o.OrderDate IS NOT NULL
  AND o.ShipCountry = :country
GROUP BY o.ShipCountry, c.CategoryName, STRFTIME('%Y', o.OrderDate / 1000, 'unixepoch')
ORDER BY country, category, year
''')
}
