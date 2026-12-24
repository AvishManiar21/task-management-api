import { Reveal } from '../Reveal';

const NODES = [
  { id: 'TODO', x: 80, y: 130 },
  { id: 'IN_PROGRESS', x: 280, y: 130 },
  { id: 'IN_REVIEW', x: 480, y: 130 },
  { id: 'DONE', x: 680, y: 130 },
  { id: 'CANCELLED', x: 380, y: 262 },
];

const W = 132;
const H = 40;

/** Solid edges are free moves; dashed ones need a comment. Matches the seeded default workflow. */
const EDGES: { d: string; comment?: boolean; label?: { x: number; y: number; text: string } }[] = [
  { d: 'M 146 130 L 212 130' },
  { d: 'M 346 130 L 412 130' },
  { d: 'M 546 130 L 612 130' },
  { d: 'M 480 110 C 460 58, 300 58, 284 108', comment: true, label: { x: 380, y: 64, text: 'send back' } },
  { d: 'M 680 110 C 650 -6, 110 -6, 84 108', comment: true, label: { x: 380, y: 22, text: 'reopen' } },
  { d: 'M 80 150 C 80 230, 220 262, 312 262', comment: true },
  { d: 'M 280 150 C 280 200, 340 210, 356 240', comment: true },
  { d: 'M 480 150 C 480 200, 420 210, 404 240', comment: true },
];

export function WorkflowDiagram() {
  return (
    <Reveal className="group/diagram">
      <svg viewBox="0 -10 760 310" className="h-auto w-full" role="img" aria-labelledby="wf-title wf-desc">
        <title id="wf-title">Default workflow</title>
        <desc id="wf-desc">
          TODO moves to IN_PROGRESS, then IN_REVIEW, then DONE. IN_REVIEW can be sent back to IN_PROGRESS and DONE can be reopened to TODO, both with a
          comment. TODO, IN_PROGRESS and IN_REVIEW can be cancelled with a comment.
        </desc>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9" fill="none" className="stroke-ink" strokeWidth="1.6" />
          </marker>
          <marker id="arrow-accent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9" fill="none" className="stroke-brand-600" strokeWidth="1.6" />
          </marker>
        </defs>

        {EDGES.map((edge, i) => (
          <g key={edge.d}>
            <path
              d={edge.d}
              fill="none"
              pathLength={1}
              strokeWidth={1.5}
              markerEnd={edge.comment ? 'url(#arrow-accent)' : 'url(#arrow)'}
              className={`${edge.comment ? 'stroke-brand-600' : 'stroke-ink'} transition-[stroke-dashoffset] duration-1000 ease-out [stroke-dasharray:1] [stroke-dashoffset:1] group-data-[reveal=shown]/diagram:[stroke-dashoffset:0]`}
              style={{ transitionDelay: `${200 + i * 120}ms` }}
            />
            {edge.label && (
              <text x={edge.label.x} y={edge.label.y} textAnchor="middle" className="fill-brand-700 font-mono text-[11px]">
                {edge.label.text} · comment
              </text>
            )}
          </g>
        ))}
        <text x="454" y="266" className="fill-brand-700 font-mono text-[11px]">
          cancel · comment
        </text>

        {NODES.map((node) => (
          <g key={node.id}>
            <rect
              x={node.x - W / 2}
              y={node.y - H / 2}
              width={W}
              height={H}
              rx={6}
              className={node.id === 'DONE' ? 'fill-ink' : node.id === 'CANCELLED' ? 'fill-slate-100 stroke-slate-400' : 'fill-white stroke-ink'}
              strokeWidth={1.5}
              strokeDasharray={node.id === 'CANCELLED' ? '4 3' : undefined}
            />
            <text
              x={node.x}
              y={node.y + 4}
              textAnchor="middle"
              className={`font-mono text-[12px] font-medium ${node.id === 'DONE' ? 'fill-paper' : 'fill-ink'}`}
            >
              {node.id}
            </text>
          </g>
        ))}
      </svg>
    </Reveal>
  );
}
