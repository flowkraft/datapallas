/** What could not be read, said where it would stand, and a button that asks again. */
export function Unread({ id, againId, children, onAgain }: { id: string; againId: string; children: React.ReactNode; onAgain: () => void }) {
  return (
    <div id={id} role="alert" className="space-y-3 text-center text-sm text-base-content/70">
      <p>{children}</p>
      <button type="button" id={againId} onClick={onAgain} className="btn btn-sm">Try again</button>
    </div>
  );
}
