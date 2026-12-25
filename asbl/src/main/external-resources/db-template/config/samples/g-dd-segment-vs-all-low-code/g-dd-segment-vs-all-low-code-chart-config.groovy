chart('chart_dd25-chart-category-share-here-vs-everyone') {
  type 'bar'
  data {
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
    labelField 'category'
  }
}


chart('chart_dd25-chart-quarterly-index') {
  type 'line'
  data {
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
    labelField 'quarter'
  }
}


chart('chart_dd25-chart-channel-mix-here') {
  type 'pie'
  data {
    datasets {
      dataset {
        field 'share_pct'
      }
    }
    labelField 'channel'
  }
}
