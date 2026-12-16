// Sales reports: one row per salesperson of the Northwind sample database, each row is one Excel file.
// The row carries the salesperson's orders, each with its sales amount, ready for the template to list.
import java.math.RoundingMode

def employees = ctx.dbSql.rows('''
    SELECT EmployeeID, FirstName, LastName, Title
    FROM Employees
    ORDER BY EmployeeID
''')

def orderLines = ctx.dbSql.rows('''
    SELECT o.EmployeeID, o.OrderID, date(o.OrderDate / 1000, 'unixepoch') AS OrderDate,
           c.CompanyName, c.Country, d.Quantity, d.UnitPrice, d.Discount
    FROM Orders o
    JOIN Customers c ON c.CustomerID = o.CustomerID
    JOIN "Order Details" d ON d.OrderID = o.OrderID
    ORDER BY o.OrderDate, o.OrderID
''')

def salesReports = employees.collect { employee ->
    def orders = orderLines.findAll { it.EmployeeID == employee.EmployeeID }
            .groupBy { it.OrderID }
            .collect { orderId, lines ->
                def sales = lines.sum { line ->
                    def unitPrice = new BigDecimal(line.UnitPrice.toString())
                    def discount = new BigDecimal(line.Discount.toString())
                    (unitPrice * line.Quantity * (1 - discount)).setScale(2, RoundingMode.HALF_UP)
                }
                [invoiceNumber: String.format('INV-%05d', orderId),
                 orderDate    : lines[0].OrderDate,
                 customer     : lines[0].CompanyName,
                 country      : lines[0].Country,
                 sales        : sales]
            }

    [FirstName : employee.FirstName,
     LastName  : employee.LastName,
     Title     : employee.Title,
     OrderCount: orders.size(),
     FirstOrder: orders.first().orderDate,
     LastOrder : orders.last().orderDate,
     orders    : orders]
}

ctx.reportData = salesReports
