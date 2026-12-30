export type { CreatedFile, InputKind, InputValues, Kit, Template, TemplateFile, TemplateInput, TemplateProblem } from './contract/types';
export { checkValues, createDocuments, defaultValues, findTemplate, isOutdated, templateOf } from './core/createDocuments';
export { extractTemplateDraft, type ExtractedTemplateDraft } from './core/extractTemplate';
export { mergeKits } from './core/mergeKits';
export { defineTemplateExtra, readKits, validateTemplate, type TemplateExtra } from './core/readKits';
export { namesIn, render } from './core/render';
