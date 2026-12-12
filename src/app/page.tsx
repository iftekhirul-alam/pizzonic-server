const endpoints = [
  { method: "GET", path: "/api/health", note: "Service and database status" },
  { method: "GET", path: "/api/categories", note: "List categories" },
  { method: "POST", path: "/api/categories", note: "Create (admin)" },
  { method: "GET", path: "/api/categories/:idOrSlug", note: "Read one" },
  { method: "PATCH", path: "/api/categories/:idOrSlug", note: "Update (admin)" },
  { method: "DELETE", path: "/api/categories/:idOrSlug", note: "Delete (admin)" },
  { method: "GET", path: "/api/pizzas", note: "List, search, filter, paginate" },
  { method: "POST", path: "/api/pizzas", note: "Create (admin)" },
  { method: "GET", path: "/api/pizzas/:idOrSlug", note: "Read one" },
  { method: "PATCH", path: "/api/pizzas/:idOrSlug", note: "Update (admin)" },
  { method: "DELETE", path: "/api/pizzas/:idOrSlug", note: "Delete (admin)" },
  { method: "*", path: "/api/auth/*", note: "Better Auth handler" },
]

export default function Home() {
  return (
    <main
      style={{
        maxWidth: 720,
        margin: "48px auto",
        padding: "0 24px",
        fontFamily: "system-ui, sans-serif",
        lineHeight: 1.6,
      }}
    >
      <h1 style={{ marginBottom: 4 }}>Pizzonic API</h1>
      <p style={{ marginTop: 0, color: "#555" }}>
        Backend for the Pizzonic storefront. JSON only — the site runs on{" "}
        <code>http://localhost:3000</code>.
      </p>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
            <th style={{ padding: "8px 4px" }}>Method</th>
            <th style={{ padding: "8px 4px" }}>Path</th>
            <th style={{ padding: "8px 4px" }}>Description</th>
          </tr>
        </thead>
        <tbody>
          {endpoints.map((endpoint) => (
            <tr
              key={`${endpoint.method} ${endpoint.path}`}
              style={{ borderBottom: "1px solid #f0f0f0" }}
            >
              <td style={{ padding: "8px 4px", fontFamily: "monospace" }}>
                {endpoint.method}
              </td>
              <td style={{ padding: "8px 4px", fontFamily: "monospace" }}>
                {endpoint.path}
              </td>
              <td style={{ padding: "8px 4px", color: "#555" }}>
                {endpoint.note}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  )
}
