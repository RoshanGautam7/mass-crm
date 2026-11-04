import { useState } from 'react';

// A vertical line of steps, each one joined to the next. Each step is { key, title, subtitle, meta, state, badge, children, footer }.
//   state: done, current or upcoming
//   meta: who did it and when, small, under the title
//   children: the work that belongs to this step. Shown open on the current step, folded on the others.
//   footer: the action that moves on, only on the current step
export default function Timeline({ steps }) {
  return (
    <ol>
      {steps.map((step, i) => (
        // The key includes the state, so a step opens or folds by itself when the shipment moves on.
        <Step key={`${step.key}-${step.state}`} step={step} number={i + 1} last={i === steps.length - 1} />
      ))}
    </ol>
  );
}

function Step({ step, number, last }) {
  const { state } = step;
  const [open, setOpen] = useState(state === 'current');
  const circle = state === 'done' ? 'bg-success text-white' : state === 'current' ? 'bg-primary text-white' : 'bg-slate-200 text-slate-500';

  return (
    <li className="relative pb-6 pl-14">
      {!last && <span aria-hidden="true" className={`absolute left-[19px] top-10 bottom-0 w-0.5 ${state === 'done' ? 'bg-success' : 'bg-slate-200'}`} />}
      <span className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold ring-4 ring-white ${circle}`}>
        {state === 'done' ? '✓' : number}
      </span>

      <div className={`rounded-xl border p-4 ${state === 'current' ? 'border-primary bg-white shadow-sm' : state === 'done' ? 'border-slate-200 bg-white' : 'border-slate-200 bg-surface/60'}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className={`font-semibold ${state === 'upcoming' ? 'text-slate-500' : ''}`}>{step.title}</h3>
            {step.subtitle && <p className="text-sm text-slate-600">{step.subtitle}</p>}
            {step.meta && <p className="mt-0.5 text-xs text-slate-500">{step.meta}</p>}
          </div>
          <div className="flex items-center gap-2">
            {step.badge}
            {step.children && state !== 'current' && (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-surface">
                {open ? 'Hide details' : 'Show details'}
              </button>
            )}
          </div>
        </div>

        {open && step.children && <div className="mt-4 space-y-5 border-t border-slate-200 pt-4">{step.children}</div>}
        {state === 'current' && step.footer && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">{step.footer}</div>}
      </div>
    </li>
  );
}
