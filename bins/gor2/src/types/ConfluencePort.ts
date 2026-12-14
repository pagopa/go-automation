import type { ConfluencePage } from './ConfluencePage.js';
import type { ConfluenceUser } from './ConfluenceUser.js';

/** What the edit commands need from Confluence. */
export interface ConfluencePort {
  page(pageId: string): Promise<ConfluencePage>;
  currentUser(): Promise<ConfluenceUser>;
  update(page: ConfluencePage, body: string, message: string): Promise<void>;
}
