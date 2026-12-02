import { Link } from "react-router-dom";
import { PageShell } from "./PageShell.js";
import { useAuth } from "../context/AuthContext.js";
import { canAccessSales, defaultAuthenticatedPath } from "../lib/nav-access.js";

export function ForbiddenPage({
  title = "Not authorized",
  detail = "Your role cannot open this page.",
}: {
  title?: string;
  detail?: string;
}) {
  const { can, providers } = useAuth();
  const opts = { can, allowDevOpenAuth: providers?.allowDevOpenAuth, hasRealUser: true };
  const home = defaultAuthenticatedPath(opts);

  return (
    <PageShell background="dark-veil" title={title} description={detail}>
      <p className="muted" role="alert">
        You can go back to a page your account can open.
      </p>
      <p className="row" style={{ marginTop: "0.75rem" }}>
        <Link className="ui-btn ui-btn--primary" to={home}>
          Go to home
        </Link>
        {canAccessSales(opts) ? (
          <Link className="ui-btn ui-btn--secondary" to="/sales">
            Scan a website
          </Link>
        ) : null}
      </p>
    </PageShell>
  );
}
