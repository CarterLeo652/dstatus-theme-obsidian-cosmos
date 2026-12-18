import { memo } from "react";
import type { RouteValue, ThemeConfig } from "../dstatus-theme";
import { SdkIcon } from "./SdkIcon";

interface FooterProps {
  config: ThemeConfig;
  route: RouteValue;
}

export const Footer = memo(function Footer({ config, route }: FooterProps) {
  const isStandalone = route.layout === "standalone";

  const showSiteFooter = !isStandalone && config.footer.showFooter !== false;
  if (!showSiteFooter && !config.branding.showDStatusLink) {
    return null;
  }

  return (
    <footer className="aura-footer">
      <div className="aura-footer-inner">
        <div className="aura-footer-left">
          {showSiteFooter && (
            <>
              <span className="aura-footer-dot" aria-hidden="true" />
              <span style={{ fontWeight: 600, color: "var(--text)" }}>
                {config.footer.customText || config.site.name}
              </span>
              {config.footer.showVersion && config.site.version && (
                <>
                  <span style={{ opacity: 0.4 }}>·</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                    {config.site.version}
                  </span>
                </>
              )}
            </>
          )}
        </div>

        <div className="aura-footer-links">
          {showSiteFooter &&
            config.footer.links.map((link, idx) => (
              <a
                key={`${link.url}-${idx}`}
                href={link.url}
                target={link.newWindow ? "_blank" : undefined}
                rel={link.newWindow ? "noopener noreferrer" : undefined}
                className="aura-footer-link"
              >
                {link.icon && <SdkIcon name={link.icon} size={12} />}
                <span>{link.text}</span>
              </a>
            ))}
          {showSiteFooter && config.footer.showGithub && config.footer.githubUrl && (
            <a href={config.footer.githubUrl} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          )}
          {config.branding.showDStatusLink && (
            <a href={config.branding.href} target="_blank" rel="noopener noreferrer">
              {config.branding.text || "Powered by DStatus"}
            </a>
          )}
        </div>
      </div>
    </footer>
  );
});
