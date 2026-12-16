/**
 * The 404 the proxy answers for a slugged listing URL whose resolver answer
 * is a real NOT_FOUND (DEC-102, W2-QA2-FE1-6): a listing that left the public
 * site without closing (auto-hidden after reports, hidden by a moderator, its
 * seller deactivated), or one that never existed. Answering here, before the
 * ISR page, keeps a hidden listing from staying readable until the page
 * regenerates.
 *
 * Self-contained HTML like the 410 (no scripts, no external requests, works
 * under the CSP). It says nothing about why: the resolver tells us nothing,
 * and a hidden listing's reason is not public. Never cached by browsers or
 * CDNs (`no-store`), because the listing may come back.
 */
export function listingNotFoundResponse(): Response {
  return new Response(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex",
      "Cache-Control": "no-store",
    },
  });
}

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>This home isn't available — Nivas</title>
<style>
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0a0a0a;background:#fff;line-height:1.5}
header{border-bottom:1px solid #e5e5e5}
.bar{max-width:72rem;margin:0 auto;padding:0 16px;min-height:56px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.brand{font-weight:600;font-size:18px;color:#0a0a0a;text-decoration:none}
main{max-width:40rem;margin:0 auto;padding:48px 16px 64px}
h1{font-size:28px;line-height:1.2;margin:0 0 12px}
p{color:#525252;margin:0 0 24px}
ul{list-style:none;padding:0;margin:0 0 32px;display:grid;gap:8px}
li a{display:block;padding:12px 16px;border:1px solid #e5e5e5;border-radius:10px;color:#1d4ed8;font-weight:500;text-decoration:none}
li a:hover,li a:focus-visible{border-color:#1d4ed8;text-decoration:underline}
a:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
footer{border-top:1px solid #e5e5e5;color:#525252;font-size:14px}
footer .bar{padding:16px}
footer a{color:#404040}
</style>
</head>
<body>
<header><div class="bar"><a class="brand" href="/">Nivas</a></div></header>
<main>
<h1>This home isn't available</h1>
<p>The listing may have been taken down or the link may be wrong. You can find similar homes here.</p>
<ul><li><a href="/search">Search homes to rent or buy</a></li><li><a href="/">Browse homes by city</a></li></ul>
</main>
<footer><div class="bar"><span>© Nivas</span><a href="/safety">Safety tips</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></footer>
</body>
</html>`;
