import { Fragment } from 'react';

interface RichTextLinksProps {
  text: string;
  onNavigateInternal?: (path: string) => void;
  className?: string;
  variant?: 'blue' | 'gta6';
}

const TOKEN_RE = /(\[[^\]]+\]\((?:https?:\/\/|\/)[^\s)]+\)|(?:https?:\/\/[^\s<>()]+|\/s\/[a-z0-9]{4,12}|\/article\/[a-z0-9-%]+))/gi;

export function RichTextLinks({
  text,
  onNavigateInternal,
  className = '',
  variant = 'blue',
}: RichTextLinksProps) {
  if (!text) return null;

  const linkClass =
    variant === 'gta6'
      ? 'inline font-bold bg-gradient-to-r from-[#00D2FF] via-[#815BFF] to-[#FF4FA3] bg-clip-text text-transparent hover:opacity-80 transition-opacity [box-decoration-break:clone]'
      : 'inline font-semibold text-sky-400 hover:text-sky-300 transition-colors';

  const lines = text.split('\n');

  const isInternalPath = (url: string): string | null => {
    if (url.startsWith('/s/') || url.startsWith('/article/')) {
      return url;
    }
    try {
      const parsed = new URL(url);
      if (
        parsed.origin === window.location.origin &&
        (parsed.pathname.startsWith('/s/') || parsed.pathname.startsWith('/article/'))
      ) {
        return parsed.pathname;
      }
    } catch {
      // ignore non-URL
    }
    return null;
  };

  return (
    <div className={className}>
      {lines.map((line, lineIdx) => {
        const parts: Array<{ type: 'text' | 'link'; label: string; url?: string }> = [];
        let lastIndex = 0;
        TOKEN_RE.lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = TOKEN_RE.exec(line)) !== null) {
          if (match.index > lastIndex) {
            parts.push({ type: 'text', label: line.slice(lastIndex, match.index) });
          }
          const raw = match[0];
          const mdMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
          if (mdMatch) {
            parts.push({ type: 'link', label: mdMatch[1], url: mdMatch[2] });
          } else {
            parts.push({ type: 'link', label: raw, url: raw });
          }
          lastIndex = TOKEN_RE.lastIndex;
        }
        if (lastIndex < line.length) {
          parts.push({ type: 'text', label: line.slice(lastIndex) });
        }

        return (
          <Fragment key={lineIdx}>
            {parts.map((part, idx) => {
              if (part.type === 'text' || !part.url) {
                return <Fragment key={idx}>{part.label}</Fragment>;
              }
              const internalPath = isInternalPath(part.url);
              if (internalPath && onNavigateInternal) {
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onNavigateInternal(internalPath)}
                    className={`${linkClass} cursor-pointer`}
                  >
                    {part.label}
                  </button>
                );
              }
              return (
                <a
                  key={idx}
                  href={part.url}
                  target={internalPath ? '_self' : '_blank'}
                  rel={internalPath ? undefined : 'noopener noreferrer'}
                  className={linkClass}
                >
                  {part.label}
                </a>
              );
            })}
            {lineIdx < lines.length - 1 && <br />}
          </Fragment>
        );
      })}
    </div>
  );
}
