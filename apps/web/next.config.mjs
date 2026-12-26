// The browser calls /api on this site; Next forwards it to the backend, so no CORS or secrets in the browser
export default { async rewrites() { return [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:4000"}/api/:path*` }]; } };
