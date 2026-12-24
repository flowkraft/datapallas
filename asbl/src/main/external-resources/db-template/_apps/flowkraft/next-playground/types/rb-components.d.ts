declare namespace JSX {
  interface IntrinsicElements {
    "rb-tabulator": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        "api-key"?: string
      },
      HTMLElement
    >
    "rb-chart": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        "api-key"?: string
      },
      HTMLElement
    >
    "rb-pivot-table": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        "api-key"?: string
      },
      HTMLElement
    >
    "rb-parameters": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        "api-key"?: string
        // One under the other (the default), or side by side above a dashboard.
        "layout"?: "form" | "bar"
      },
      HTMLElement
    >
    "rb-report": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        "api-key"?: string
      },
      HTMLElement
    >
  }
}

export {}
