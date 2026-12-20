import helmet from "helmet";

export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        "style-src-attr": ["'unsafe-inline'"],
        "img-src": ["'self'", "data:", "https://covers.openlibrary.org"],
      },
    },
  });
}
