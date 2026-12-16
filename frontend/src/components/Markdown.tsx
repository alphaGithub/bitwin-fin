import ReactMarkdown from 'react-markdown'

export function Markdown({ children }: { children?: string | null }) {
  if (!children) return null
  return (
    <div className="prose-memo">
      <ReactMarkdown
        components={{
          a: ({ href, children: c }) => <a href={href} target="_blank" rel="noopener noreferrer">{c}</a>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
