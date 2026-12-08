import type { RegionView } from "../dstatus-theme";
import { getDs } from "../sdk";

export function RegionFlag({
  region,
  size = 14,
}: {
  region?: Pick<RegionView, "code" | "name" | "flagUrl"> | null;
  size?: number;
}) {
  const ds = getDs();
  const url = region?.flagUrl || (region?.code ? ds.assets.flag(region.code) : null);

  if (url) {
    return (
      <img
        src={url}
        alt={region?.name || region?.code || ""}
        width={Math.round(size * 1.35)}
        height={size}
        style={{
          width: Math.round(size * 1.35),
          height: size,
          objectFit: "cover",
          borderRadius: 2,
          flexShrink: 0,
          boxShadow: "0 0 0 1px var(--border-strong)",
        }}
      />
    );
  }

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 4px",
        height: size,
        fontSize: 9.5,
        fontFamily: "var(--font-mono)",
        fontWeight: 800,
        borderRadius: 3,
        background: "var(--surface-elevated)",
        color: "var(--text-secondary)",
        border: "1px solid var(--border)",
        flexShrink: 0,
      }}
    >
      {(region?.code || "GL").toUpperCase()}
    </span>
  );
}
