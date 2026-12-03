// Shown right away when a screen of the app is opened (Next wraps every page in Suspense with this fallback and can
// prefetch it), so a click never looks frozen while the server prepares the page (speed review 02/12/2026).
// Redirects keep working: the layout's (login, terms, monthly fee) run before this boundary and stay HTTP 307; a page's
// own redirect after the skeleton was sent becomes a client-side redirect (Next inserts a meta tag), which browsers
// follow the same way. No HTML page of /app is consumed by anything other than a browser.
export default function Loading() {
  return (
    <section aria-busy="true" aria-label="Carregando a página" className="space-y-4">
      <span className="sr-only">Carregando...</span>
      <div className="h-8 w-56 animate-pulse rounded-md bg-surface-muted" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded bg-surface-muted" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map(i => <div key={i} className="h-24 animate-pulse rounded-xl border border-line bg-surface" />)}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />
    </section>
  )
}
