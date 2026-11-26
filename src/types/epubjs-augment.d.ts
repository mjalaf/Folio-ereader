import type Contents from 'epubjs/types/contents';
import type Section from 'epubjs/types/section';

export interface EpubSearchMatch {
  cfi: string;
  excerpt: string;
}

export interface AugmentedSection extends Omit<Section, 'find' | 'load'> {
  find: (query: string) => EpubSearchMatch[];
  search?: (query: string, maxSeqEle?: number) => EpubSearchMatch[];
  load: (request?: (url: string) => Promise<unknown>) => Promise<Document>;
}

export interface AugmentedSpine {
  spineItems?: AugmentedSection[];
}

export type ContentsList = Contents[];
