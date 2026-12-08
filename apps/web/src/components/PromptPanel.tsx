import { useState } from 'react';
import { ApiError } from '../api';

interface Props {
  prompt: string;
  /** Imports the pasted text. Throw (ideally an `ApiError`) to show why it was rejected. */
  onImport: (text: string) => Promise<void>;
}

/** Step two of generation: copy the prompt into a model, paste its JSON reply back. */
export function PromptPanel({ prompt, onImport }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<{ message: string; issues: string[] } | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      // No clipboard access (e.g. insecure context): leave the text selected to copy by hand.
      document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Prompt"]')?.select();
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onImport(text);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({
          message: e.body.error ?? e.message,
          issues: (e.body.issues ?? [])
            .slice(0, 8)
            .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message)),
        });
      } else {
        setError({ message: (e as Error).message, issues: [] });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="prompt-panel">
      <p className="muted">
        1. Copy this prompt into Claude. 2. Paste the JSON it replies with below.
      </p>
      <textarea aria-label="Prompt" readOnly rows={6} value={prompt} />
      <div className="row">
        <button type="button" onClick={copy}>
          {copied ? 'Copied ✓' : 'Copy prompt'}
        </button>
      </div>
      <textarea
        aria-label="Model result"
        placeholder="Paste the model's JSON reply here"
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {error && (
        <div role="alert" className="error">
          <strong>{error.message}</strong>
          {error.issues.length > 0 && (
            <ul>
              {error.issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
          <small>Nothing was imported. Fix the reply (or ask the model to) and paste again.</small>
        </div>
      )}
      <div className="row">
        <button type="button" disabled={busy || !text.trim()} onClick={submit}>
          {busy ? 'Importing…' : 'Import'}
        </button>
      </div>
    </div>
  );
}
