/** A name and what stands under it; a fact without a value is left out. */
export type Fact = readonly [name: string, value: string | null | undefined | false];

export function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="guide-facts">
      {facts.map(
        ([name, value]) =>
          value && (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
