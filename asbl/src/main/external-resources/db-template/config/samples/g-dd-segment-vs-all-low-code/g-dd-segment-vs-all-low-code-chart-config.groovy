chart('chart_dd25-chart-category-share-here-vs-everyone') {
  type 'bar'
  data {
    labelField 'category'
    datasets {
      dataset {
        field 'share_here_pct'
        label 'Here, % of revenue'
      }
      dataset {
        field 'share_everywhere_pct'
        label 'Everywhere, % of revenue'
      }
    }
  }
}


chart('chart_dd25-chart-quarterly-index') {
  type 'line'
  data {
    labelField 'quarter'
    datasets {
      dataset {
        field 'index_here'
        label 'Here'
      }
      dataset {
        field 'index_everywhere'
        label 'Everywhere'
      }
    }
  }
}


chart('chart_dd25-chart-channel-mix-here') {
  type 'pie'
  data {
    labelField 'channel'
    datasets {
      dataset {
        field 'share_pct'
        label '% of orders'
      }
    }
  }
}
