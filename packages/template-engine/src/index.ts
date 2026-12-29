export type { CreatedFile, InputKind, InputValues, Kit, SectionNoteSeed, Template, TemplateFile, TemplateInput, TemplateProblem, TemplateSource } from './contract/types';
export { checkValues, createDocuments, defaultValues, findTemplate, isOutdated, templateOf } from './core/createDocuments';
export { extractTemplateDraft, type ExtractedTemplateDraft } from './core/extractTemplate';
export { mergeKits } from './core/mergeKits';
export { readKits, validateTemplate, type ReadKitsOptions } from './core/readKits';
export { namesIn, render } from './core/render';
