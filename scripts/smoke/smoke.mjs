const apiBaseUrl = process.env.API_BASE_URL ?? "http://localhost:3000";
const webBaseUrl = process.env.WEB_BASE_URL ?? "http://localhost:3001";

const checks = [
	["api health", `${apiBaseUrl}/health`],
	["web home", webBaseUrl],
];

for (const [name, url] of checks) {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`${name} failed: ${response.status} ${response.statusText}`);
	}
	if (url === webBaseUrl) {
		if (/(?:^|,)\s*h3(?:-\d+)?\s*=/i.test(response.headers.get("alt-svc") ?? "")) {
			throw new Error("HTTP/3 advertised but production only publishes TCP port 443");
		}
		const html = await response.text();
		const head = html.split("</head>")[0];
		if (!/<style[^>]*>[^<]*\.loading-page\s*\{/.test(head) || /<link[^>]+rel="stylesheet"/.test(head)) {
			throw new Error("PWA startup requires inline styles without a blocking stylesheet");
		}
	}
	console.log(`${name} ok`);
}
