import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function cleanLatexFragment(expr: string): string {
  return expr
    .replace(/\\(?:text|mathrm|textbf|mathbf|textit)\{([^}]*)\}/g, "$1")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)")
    .replace(/\\approx/g, "≈")
    .replace(/\\pm/g, "±")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\geq?/g, "≥")
    .replace(/\\leq?/g, "≤")
    .replace(/\\neq/g, "≠")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\rho/g, "ρ")
    .replace(/\\sigma/g, "σ")
    .replace(/\\mu/g, "μ")
    .replace(/\^\s*\\circ/g, "°")
    .replace(/\\degree/g, "°")
    .replace(/\\%/g, "%")
    .replace(/[{}]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function sanitizeAiMarkdown(raw: string): string {
  const segments = raw.split(/(```[\s\S]*?```)/g);
  return segments
    .map((segment) => {
      if (segment.startsWith("```")) return segment;

      // Normalize display math blocks $$...$$
      let out = segment.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner: string) =>
        cleanLatexFragment(inner)
      );

      // Normalize inline LaTeX wrappers like $11.72\text{ m/s}$ or $-1,832.26\text{ kW}$
      // while leaving genuine currency values like $100 untouched.
      out = out.replace(/\$([^\n$]+?)\$/g, (full, inner: string) => {
        if (/[\\^_{}]/.test(inner)) {
          return cleanLatexFragment(inner);
        }
        return full;
      });

      // Catch any stray LaTeX unit macros outside $ delimiters
      out = out.replace(/\\(?:text|mathrm|textbf|mathbf)\{([^}]*)\}/g, "$1");
      return out;
    })
    .join("");
}

export function MarkdownRenderer({ content, className = "" }: MarkdownRendererProps) {
  const normalized = sanitizeAiMarkdown(content);
  return (
    <div className={`windwise-markdown text-[13px] leading-relaxed text-retro-ink ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-3 mt-4 border-b-[1.5px] border-retro-ink pb-1.5 font-serif text-xl font-bold text-retro-ink first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2.5 mt-4 border-b border-retro-ink/30 pb-1 font-serif text-lg font-bold text-retro-ink first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-2 mt-3.5 font-serif text-base font-bold text-retro-ink first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mb-1.5 mt-3 font-mono text-xs font-bold uppercase tracking-wider text-retro-ink">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="mb-2.5 leading-relaxed text-retro-ink">{children}</p>,
          ul: ({ children }) => (
            <ul className="mb-3 list-disc space-y-1 pl-5 text-retro-ink">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-3 list-decimal space-y-1 pl-5 text-retro-ink">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-bold text-retro-ink">{children}</strong>
          ),
          hr: () => <hr className="my-4 border-t-[1.5px] border-retro-ink/25" />,
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-r-[4px] border-l-4 border-retro-ink bg-retro-parchment/70 px-3.5 py-2 text-xs text-retro-muted">
              {children}
            </blockquote>
          ),
          code: ({ className: codeClass, children }) => {
            const isBlock = Boolean(codeClass);
            return isBlock ? (
              <pre className="my-3 overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink bg-retro-parchment p-3 font-mono text-xs text-retro-ink">
                <code>{children}</code>
              </pre>
            ) : (
              <code className="rounded-[3px] border border-retro-ink/30 bg-retro-parchment px-1.5 py-0.5 font-mono text-[11px] font-semibold text-retro-ink">
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
              <table className="w-full text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-retro-ink/20 bg-retro-paper">{children}</tbody>
          ),
          th: ({ children }) => <th className="px-3 py-2">{children}</th>,
          td: ({ children }) => (
            <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-retro-ink">
              {children}
            </td>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
