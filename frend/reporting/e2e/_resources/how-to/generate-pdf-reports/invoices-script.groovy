// Invoices: one row per order of the Northwind sample database, each row is one invoice.
// The row carries the invoice's lines and its totals, ready for the template to print.
import java.math.RoundingMode
import java.time.LocalDate
import java.time.format.DateTimeFormatter

def money = { BigDecimal amount -> String.format(Locale.US, '%,.2f', amount) }
def day = { LocalDate date -> date.format(DateTimeFormatter.ofPattern('dd MMM yyyy', Locale.US)) }

def orders = ctx.dbSql.rows('''
    SELECT o.OrderID, date(o.OrderDate / 1000, 'unixepoch') AS OrderDate, o.Freight,
           c.CompanyName, c.ContactName, c.Address, c.PostalCode, c.City, c.Country,
           s.CompanyName AS Shipper
    FROM Orders o
    JOIN Customers c ON c.CustomerID = o.CustomerID
    JOIN Shippers s ON s.ShipperID = o.ShipVia
    ORDER BY o.OrderID
''')

def invoices = orders.collect { order ->
    def lines = ctx.dbSql.rows('''
        SELECT p.ProductName, d.Quantity, d.UnitPrice, d.Discount
        FROM "Order Details" d
        JOIN Products p ON p.ProductID = d.ProductID
        WHERE d.OrderID = ?
        ORDER BY p.ProductName
    ''', [order.OrderID]).collect { line ->
        def unitPrice = new BigDecimal(line.UnitPrice.toString())
        def discount = new BigDecimal(line.Discount.toString())
        def amount = (unitPrice * line.Quantity * (1 - discount)).setScale(2, RoundingMode.HALF_UP)
        [product  : line.ProductName,
         quantity : line.Quantity,
         unitPrice: money(unitPrice),
         discount : discount > 0 ? (discount * 100).stripTrailingZeros().toPlainString() + '%' : '',
         amount   : amount]
    }
    def subtotal = lines.sum { it.amount }
    def freight = new BigDecimal(order.Freight.toString()).setScale(2, RoundingMode.HALF_UP)
    def invoiceDate = LocalDate.parse(order.OrderDate)

    [InvoiceNumber: String.format('INV-%05d', order.OrderID),
     InvoiceDate  : day(invoiceDate),
     DueDate      : day(invoiceDate.plusDays(30)),
     CustomerName : order.CompanyName,
     ContactName  : order.ContactName,
     Address      : order.Address,
     PostalCity   : "${order.PostalCode ?: ''} ${order.City}".trim(),
     Country      : order.Country,
     ShipVia      : order.Shipper,
     Subtotal     : money(subtotal),
     Freight      : money(freight),
     Total        : money(subtotal + freight),
     lines        : lines.collect { it + [amount: money(it.amount)] }]
}

ctx.reportData = invoices
