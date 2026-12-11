/** Points one link inside a node to a section of the same page, optionally with a new link text. */
export interface LinkToSectionOperation {
  readonly op: 'link-to-section';
  readonly node: string;
  readonly link: string;
  readonly section: string;
  readonly text?: string;
}
