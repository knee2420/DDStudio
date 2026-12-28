import { createBook, type BookPage } from 'dev-book';
import './dev.css';

export const App = createBook('entitlement', import.meta.glob<BookPage>('./pages/*.page.tsx', { eager: true, import: 'default' }));
