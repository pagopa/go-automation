/** Data of the run shown in the HTML report header and footer. */
export interface HtmlReportContext {
  readonly generatedAt: Date;
  readonly scriptName: string;
  readonly scriptVersion: string;
}
