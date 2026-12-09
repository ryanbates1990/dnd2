import ReactMarkdown from 'react-markdown';

/** Renders markdown from our own builders. react-markdown ignores raw HTML, so this is safe. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown>{children}</ReactMarkdown>
    </div>
  );
}
