/**
 * AthenaAvatar — Athena's round head picture (Corinthian helmet, olive wreath, dark locks), /assets/athena/athena-head.svg: a finished circular
 * avatar (its own disc and rim) in the same style as the other agents' heads (components/chat/AgentAvatar.tsx). Being an SVG,
 * it stays crisp at any size.
 */
export function AthenaAvatar({
  size = 32,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src="/assets/athena/athena-head.svg"
      alt="Athena"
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
 * AthenaFull — the whole standing character (not just the head). Used where we
 * want users to recognise the full figure at a glance, e.g. the Chat2DB empty
 * state. Being an SVG it stays crisp at any size.
 */
export function AthenaFull({
  height = 150,
  className = "",
}: {
  height?: number;
  className?: string;
}) {
  return (
    <img
      src="/assets/athena/athena-talking.svg"
      alt="Athena"
      className={className}
      style={{ height, width: "auto", maxWidth: "none", display: "inline-block" }}
    />
  );
}
