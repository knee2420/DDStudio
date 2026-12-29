export type { CitationLink, CitationStyle, InTextOptions, NewCitation, ScholarFound, ScholarProvider, ScholarQuery } from './contract/types';
export { createCitations, isSameWork, mergeCitations, readDoi, uniqueCitations } from './core/citations';
export { citationLink, citedOrder, readCitationLinks, restyle, writeReferences } from './core/document';
export { parseBibtex, parseRis } from './core/formats';
export { parseName, parseNames } from './core/names';
export { createScholarSearch, crossref, openAlex } from './core/scholar';
export { citationStyles, formatInText, formatReference } from './core/styles';
