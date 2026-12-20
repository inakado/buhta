import "./globals.css";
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
	icons: {
		// Next.js отдельно добавляет favicon.ico с хешем сборки.
		icon: [{ url: "/icon.svg?v=whale", type: "image/svg+xml", sizes: "any" }],
		apple: [{ url: "/apple-touch-icon.png?v=whale", sizes: "180x180", type: "image/png" }],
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
			<body>{children}</body>
		</html>
	);
}
