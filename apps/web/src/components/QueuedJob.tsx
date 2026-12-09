import { PromptPanel } from './PromptPanel';

interface Props {
  jobId: number;
  prompt: string;
  onOpenQueue: () => void;
  /** Imports a result pasted by hand (the fallback to the run-queue skill). */
  onImport: (text: string) => Promise<void>;
}

/** Shown after Generate: the job is in the queue; the prompt is there if the DM runs it by hand. */
export function QueuedJob({ jobId, prompt, onOpenQueue, onImport }: Props) {
  return (
    <div className="queued" role="status">
      <p>
        <strong>✓ Queued as job #{jobId}.</strong> Run the <code>run-queue</code> skill in a Claude
        Code session; the result imports by itself.
      </p>
      <div className="row">
        <button onClick={onOpenQueue}>Open queue</button>
      </div>
      <details>
        <summary>Run by hand instead</summary>
        <PromptPanel prompt={prompt} onImport={onImport} />
      </details>
    </div>
  );
}
