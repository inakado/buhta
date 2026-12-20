/** @type {import('next').NextConfig} */
const nextConfig = {
	transpilePackages: ["@buhta/shared"],
	async rewrites() {
		// Один PNG для явной ссылки и стандартных путей, которые запрашивает iOS.
		return [
			"/apple-touch-icon-180x180.png",
			"/apple-touch-icon-precomposed.png",
			"/apple-touch-icon-180x180-precomposed.png",
		].map((source) => ({ source, destination: "/apple-touch-icon.png" }));
	},
};

export default nextConfig;
