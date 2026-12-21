import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import product from '../../../../product.json';

function App() {
  return <h1>{product.nameLong}</h1>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
