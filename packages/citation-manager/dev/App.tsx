import { createBook, type BookPage } from 'dev-book';

export const App = createBook('citation-manager', import.meta.glob<BookPage>('./pages/*.page.tsx', { eager: true, import: 'default' }));
