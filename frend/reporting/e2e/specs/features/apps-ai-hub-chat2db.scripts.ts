import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * Athena's scripted answers for apps-ai-hub-chat2db.spec.ts. Chat2DB runs her ```sql blocks for real on the Northwind
 * SQLite test database (the spec's "Northwind Test" connection), her ```python charts on the result, and shows her
 * ```plantuml diagrams: what the spec checks comes from the database, not from these words.
 */

/** The Northwind facts the journeys check (the sample database DataPallas ships). */
export const NORTHWIND = {
  bestCustomer: 'Cactus Comidas para llevar',
  germanCustomers: 11,
  frenchCustomers: 2,
};

export const QUESTION = {
  best: 'Who are our five best customers by revenue?',
  germany: 'Keep only the customers in Germany, by name.',
  chart: 'Chart that as bars, please.',
  er: 'Draw me an ER diagram of customers and orders.',
  wrongColumn: 'What is the average discount per shipper?',
};

export const SQL = {
  best:
    'SELECT c.CompanyName, ROUND(SUM(d.UnitPrice * d.Quantity * (1 - d.Discount)), 2) AS Revenue\n' +
    'FROM Customers c\nJOIN Orders o ON o.CustomerID = c.CustomerID\nJOIN "Order Details" d ON d.OrderID = o.OrderID\n' +
    'GROUP BY c.CompanyName\nORDER BY Revenue DESC\nLIMIT 5;',
  germany: "SELECT CompanyName, City FROM Customers WHERE Country = 'Germany' ORDER BY CompanyName;",
  // Orders has no DiscountRate: the database refuses it, as a real wrong guess of a column would be
  wrongColumn:
    'SELECT s.CompanyName, AVG(o.DiscountRate) AS AvgDiscount\nFROM Shippers s\nJOIN Orders o ON o.ShipVia = s.ShipperID\nGROUP BY s.CompanyName;',
  // the SQL panel's own queries (typed by the user, no agent)
  panelGermany: "SELECT CompanyName, Country FROM Customers WHERE Country = 'Germany'",
  panelFrance: "SELECT CompanyName, Country FROM Customers WHERE Country = 'France'",
};

const fenced = (lang: string, code: string) => '```' + lang + '\n' + code + '\n```';

export const CHAT2DB_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'best-customers',
      when: 'five best customers by revenue',
      turns: [{ text: `Here are the five customers with the most revenue, from their orders' lines.\n\n${fenced('sql', SQL.best)}\n\nThe table is the answer.` }],
    },
    {
      name: 'only-germany',
      when: 'only the customers in Germany',
      turns: [{ text: `The same customers narrowed to Germany, by name.\n\n${fenced('sql', SQL.germany)}` }],
    },
    {
      name: 'chart-that',
      when: 'chart that as bars',
      turns: [{
        text: 'Here is the revenue of each of them as bars.\n\n' + fenced('python', [
          'import matplotlib.pyplot as plt',
          'plt.figure(figsize=(7, 3.5))',
          "plt.bar(df['CompanyName'], df['Revenue'])",
          "plt.xticks(rotation=30, ha='right')",
          "plt.ylabel('Revenue')",
          'plt.tight_layout()',
          'plt.show()',
        ].join('\n')),
      }],
    },
    {
      name: 'er-diagram',
      when: 'ER diagram of customers and orders',
      turns: [{
        text: 'Customers place Orders; each order has its lines in Order Details.\n\n' + fenced('plantuml', [
          '@startuml',
          'entity Customers {\n  * CustomerID\n  --\n  CompanyName\n  Country\n}',
          'entity Orders {\n  * OrderID\n  --\n  CustomerID\n  OrderDate\n}',
          'entity "Order Details" as OD {\n  * OrderID\n  * ProductID\n  --\n  UnitPrice\n  Quantity\n}',
          'Customers ||--o{ Orders',
          'Orders ||--|{ OD',
          '@enduml',
        ].join('\n')),
      }],
    },
    {
      name: 'wrong-column',
      when: 'average discount per shipper',
      turns: [{ text: `The average discount each shipper's orders got.\n\n${fenced('sql', SQL.wrongColumn)}` }],
    },
    {
      name: 'explain-panel-sql',
      when: "Country = 'France'",
      turns: [{ text: 'This query lists the French customers: each company name with its country, nothing summed.' }],
    },
    {
      name: 'explore-my-data-prompt',
      when: 'explore my data just by asking questions in plain English',
      turns: [{ text: 'Gladly. Ask me about your data in plain words, one question at a time: I write the SQL, Chat2DB runs it, and you see the table.' }],
    },
  ],
};
