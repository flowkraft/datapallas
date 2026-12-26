/*
 * CFO Dashboard - Chart Configurations
 * Models the CFO Analytics Dashboard (Northwind Traders) with named chart components.
 *
 * The page that shows these charts writes the title over each of them. Their colors and their legend come by
 * themselves. No dashboard around them says the currency, so each chart says its own.
 */

// Revenue Trend: the revenue of 6 months against the target of each month
chart('revenueTrend') {
  type 'line'
  data {
    labelField 'Month'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
    }
  }
  goalField 'Target'
  format 'currency'; currency 'USD'; decimals 0
}

// Revenue by Category: the parts of the revenue, each with its share
chart('revenueByCategory') {
  type 'doughnut'
  data {
    labelField 'Category'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
    }
  }
  format 'currency'; currency 'USD'; decimals 0
}

// Accounts Receivable Aging: here a color means something, from healthy to overdue, so the chart names its own
chart('arAging') {
  type 'bar'
  data {
    labelField 'Bucket'
    datasets {
      dataset {
        field 'Amount'
        label 'Outstanding'
        backgroundColor(['#22c55e', '#eab308', '#f97316', '#ef4444'])
      }
    }
  }
  format 'currency'; currency 'USD'; decimals 0
}

// Revenue by Country: a ranked list, its bars lying down
chart('revenueByCountry') {
  type 'row'
  data {
    labelField 'Country'
    datasets {
      dataset { field 'Revenue'; label 'Revenue' }
    }
  }
  sort 'largest'
  format 'currency'; currency 'USD'; decimals 0
}
