/** An icon by its path, in the current text colour. Decorative: pair it with text. */
export function EntryIcon({ path }: { path: string | undefined }) {
  return (
    <svg className="icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" />
    </svg>
  );
}
