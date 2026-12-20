import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "Бухта CRM",
		short_name: "Бухта",
		description: "Внутренняя CRM для учета продукции, продаж и наличных.",
		id: "/",
		scope: "/",
		start_url: "/?source=homescreen",
		display: "standalone",
		background_color: "#FFFFFF",
		theme_color: "#186598",
		icons: [
			...[192, 512].flatMap((size) => {
				const icon = {
					src: `/icons/icon-${size}.png?v=whale`,
					sizes: `${size}x${size}`,
					type: "image/png",
				};
				return [{ ...icon, purpose: "any" as const }, { ...icon, purpose: "maskable" as const }];
			}),
			{
				src: "/icon.svg?v=whale",
				sizes: "any",
				type: "image/svg+xml",
				purpose: "maskable",
			},
		],
	};
}
