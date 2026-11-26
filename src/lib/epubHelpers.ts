import type Book from 'epubjs/types/book';
import type { AugmentedSection, AugmentedSpine } from '../types/epubjs-augment';

export function getBookSpineItems(book: Book): AugmentedSection[] {
  const spine = book.spine as unknown as AugmentedSpine | undefined;
  return spine?.spineItems ?? [];
}
