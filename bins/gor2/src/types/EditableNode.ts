/** A node of the page that a plan can address, shown as text. */
export interface EditableNode {
  readonly id: string;
  readonly tag: string;
  readonly section?: string;
  readonly text: string;
}
