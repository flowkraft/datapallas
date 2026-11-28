/**
 * MnemosyneAvatar — Mnemosyne's round head picture (copper hair, gold leaf diadem), /assets/mnemosyne/mnemosyne-head.svg: a finished circular
 * avatar (its own disc and rim) in the same style as the other agents' heads (components/chat/AgentAvatar.tsx). Being an SVG,
 * it stays crisp at any size.
 */
export function MnemosyneAvatar({
  size = 32,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src="/assets/mnemosyne/mnemosyne-head.svg"
      alt="Mnemosyne"
      className={className}
      style={{
        display: "inline-block",
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: "middle",
        maxWidth: "none", // override Tailwind preflight's img{max-width:100%}
      }}
    />
  );
}

/**
 * MnemosyneFull — the whole standing Mnemosyne character (goddess of memory &
 * learning), the same art used in the DataZeus / DataPallas learning videos.
 * Parallel to AthenaFull; used for the "Chat with Mnemosyne" hero on the Agents
 * page. Height-based with width:auto, so it stays crisp and undistorted at any
 * size regardless of the SVG's native viewBox.
 */
export function MnemosyneFull({
  height = 150,
  className = "",
}: {
  height?: number;
  className?: string;
}) {
  return (
    <img
      src="/assets/mnemosyne/mnemosyne-talking.svg"
      alt="Mnemosyne"
      className={className}
      style={{ height, width: "auto", maxWidth: "none", display: "inline-block" }}
    />
  );
}
