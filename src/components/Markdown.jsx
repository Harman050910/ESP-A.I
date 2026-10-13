/**
 * Tiny markdown-ish renderer. Handles fenced code, inline code, bold, italics,
 * blockquotes and links — enough for AI output without shipping a full MD stack.
 */

function splitCode(text) {
  const parts = [];
  const re = /```(\w+)?\s*\n?([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ type: "text", value: text.slice(last, m.index) });
    parts.push({ type: "code", lang: m[1] || "cpp", value: m[2].replace(/\n$/, "") });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

function Inline({ text }) {
  // minimal inline formatting: `code`, **bold**, *italic*, links
  const parts = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[([^\]]+)\]\(([^)]+)\))|(>.*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) parts.push(<code key={parts.length} className="rounded bg-ink-700/60 px-1 py-0.5 text-[11px] text-emerald-300">{m[1].slice(1, -1)}</code>);
    else if (m[2]) parts.push(<strong key={parts.length} className="font-semibold text-slate-100">{m[2].slice(2, -2)}</strong>);
    else if (m[3]) parts.push(<em key={parts.length} className="italic text-slate-300">{m[3].slice(1, -1)}</em>);
    else if (m[4]) parts.push(<a key={parts.length} href={m[6]} target="_blank" rel="noreferrer" className="text-brand-400 underline underline-offset-2">{m[5]}</a>);
    else if (m[7]) parts.push(<span key={parts.length} className="block border-l-2 border-slate-600 pl-2 text-slate-400">{m[7].slice(1).trim()}</span>);
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export default function Md({ text }) {
  return (
    <div className="space-y-1.5 text-[12px] leading-relaxed text-slate-200">
      {splitCode(text).map((part, i) =>
        part.type === "code" ? (
          <pre key={i} className="mono overflow-x-auto rounded-md border border-ink-700 bg-ink-950 p-2.5 text-[11px] leading-relaxed text-emerald-200">
            {part.value}
          </pre>
        ) : (
          <div key={i} className="whitespace-pre-wrap break-words">
            {part.value.split("\n").map((ln, j) => (
              <Inline key={j} text={ln} />
            ))}
          </div>
        ),
      )}
    </div>
  );
}