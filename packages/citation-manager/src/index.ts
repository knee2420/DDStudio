export type { Citation, CitationAuthor, CitationExtra, CitationStyle, InTextOptions, NewCitation, ScholarFound, ScholarProvider, ScholarQuery } from './contract/types';
export { createCitations, isSameWork, mergeCitations, readDoi, uniqueCitations } from './core/citations';
export { parseBibtex, parseRis } from './core/formats';
export { parseName, parseNames } from './core/names';
export { createScholarSearch, crossref, openAlex } from './core/scholar';
export { citationStyles, formatInText, formatReference, listReferences } from './core/styles';
