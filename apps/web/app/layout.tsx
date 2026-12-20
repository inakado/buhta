import { startupStyles } from "./startup-styles";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	title: "Бухта CRM",
	description: "Внутренняя CRM для учета продукции, продаж и наличных.",
	applicationName: "Бухта",
	appleWebApp: {
		capable: true,
		title: "Бухта",
		statusBarStyle: "default",
	},
	other: { "apple-mobile-web-app-capable": "yes" },
	icons: {
		// Next.js отдельно добавляет favicon.ico с хешем сборки.
		icon: [
			{ url: "/icons/icon-192.png?v=whale", sizes: "192x192", type: "image/png" },
			{ url: "/icons/icon-512.png?v=whale", sizes: "512x512", type: "image/png" },
			{ url: "/icon.svg?v=whale", type: "image/svg+xml", sizes: "any" },
		],
		apple: [{ url: "/apple-touch-icon-180x180.png", sizes: "180x180", type: "image/png" }],
	},
};

export const viewport: Viewport = {
	themeColor: "#186598",
	width: "device-width",
	initialScale: 1,
	maximumScale: 1,
	userScalable: false,
	viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
	return (
		<html lang="ru">
			<head><style>{startupStyles}</style></head>
			<body>
				{children}
				{/* WebKit может приостановить CSS-анимации до загрузки внешних скриптов. */}
				<script>{`setTimeout(() => {
					document.querySelector(".loading-retry")?.getAnimations?.().forEach(animation => animation.finish());
				}, 9000);`}</script>
			</body>
		</html>
	);
}
