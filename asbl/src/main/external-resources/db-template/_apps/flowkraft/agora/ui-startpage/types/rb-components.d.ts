declare namespace JSX {
  interface IntrinsicElements {
    "rb-tabulator": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "component-id"?: string
        "api-base-url"?: string
      },
      HTMLElement
    >
    "rb-chart": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "component-id"?: string
        "api-base-url"?: string
      },
      HTMLElement
    >
    "rb-pivot-table": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "component-id"?: string
        "api-base-url"?: string
      },
      HTMLElement
    >
    "rb-value": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "component-id"?: string
        "api-base-url"?: string
        field?: string
        format?: string
      },
      HTMLElement
    >
    "rb-slicer": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "component-id"?: string
        "api-base-url"?: string
        field?: string
      },
      HTMLElement
    >
    "rb-cube-renderer": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "connection-id"?: string
        "api-base-url"?: string
        "cube-name"?: string
        "show-hidden"?: boolean | string
        // The live cube of a published dashboard (W2), and the author's own cube (W4.8).
        "report-id"?: string
        "component-id"?: string
        "embed-token"?: string
        "cube-id"?: string
        "default-fields"?: string
        // What the answer is drawn as: value | chart | table (W3 on the canvas, the widget file
        // in a dashboard).
        "display"?: string
        "read-only"?: boolean | string
      },
      HTMLElement
    >
    "rb-parameters": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
        // One under the other (the default), or side by side above a dashboard.
        "layout"?: "form" | "bar"
      },
      HTMLElement
    >
    "rb-report": React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLElement> & {
        "report-id"?: string
        "api-base-url"?: string
      },
      HTMLElement
    >
  }
}

export {}
