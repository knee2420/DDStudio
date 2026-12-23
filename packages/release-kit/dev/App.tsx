import { createBook, type BookPage } from 'dev-book';

export const App = createBook(
  'release-kit',
  import.meta.glob<BookPage>('./pages/*.page.tsx', { eager: true, import: 'default' }),
);
