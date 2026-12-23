import { useDocuments } from '@embedpdf/react/runtime';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import { useMessages } from '../../parts/messages';

export function Unlock({ id }: { id: string }) {
  const m = useMessages();
  const documents = useDocuments();
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="renderer-notice"
      onSubmit={(event) => {
        event.preventDefault();
        setWrong(false);
        documents.unlock(id, { password }).catch(() => setWrong(true));
      }}
    >
      <strong>{m.locked}</strong>
      <Input type="password" size="sm" autoFocus aria-label={m.password} placeholder={m.password} value={password} onValueChange={setPassword} />
      <Button type="submit" size="sm" variant="primary" disabled={!password}>{m.open}</Button>
      {wrong && <small role="alert">{m.wrongPassword}</small>}
    </form>
  );
}
