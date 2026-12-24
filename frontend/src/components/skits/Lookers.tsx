type Person = { id: string; name: string };

/** Something people of a scene may do: off, or who does it. Turning it on picks everyone. */
export function WhoDoes({ label, legend, people, picked, disabled, onChange, children }: { label: string; legend: string; people: Person[]; picked: string[]; disabled: boolean; onChange: (ids: string[]) => void; children?: React.ReactNode }) {
  const on = picked.length > 0;
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1.5 text-ink">
        <input type="checkbox" className="accent-[var(--accent)]" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked ? people.map((m) => m.id) : [])} />
        {label}
      </label>
      {on && (
        <fieldset disabled={disabled} className="space-y-1 ps-5">
          <legend className="text-ink-muted">{legend}</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {people.map((m) => (
              <label key={m.id} className="flex items-center gap-1 text-ink">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={picked.includes(m.id)}
                  onChange={(e) => onChange(people.map((x) => x.id).filter((id) => (id === m.id ? e.target.checked : picked.includes(id))))}
                />
                {m.name}
              </label>
            ))}
          </div>
          {children}
        </fieldset>
      )}
    </div>
  );
}

/** "Look at the zoomed character": who turns their head to the person the camera goes to. */
export const Lookers = (props: { people: Person[]; picked: string[]; disabled: boolean; onChange: (ids: string[]) => void }) => <WhoDoes label="Look at the zoomed character" legend="Who turns their head" {...props} />;
