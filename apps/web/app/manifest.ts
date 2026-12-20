import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "Бухта CRM",
		short_name: "Бухта",
		description: "Внутренняя CRM для учета продукции, продаж и наличных.",
		start_url: "/",
		display: "standalone",
		background_color: "#FFFFFF",
		theme_color: "#186598",
		icons: [
			{
				src: "/icon.svg?v=whale",
				sizes: "any",
				type: "image/svg+xml",
				purpose: "maskable",
			},
			...[192, 512].flatMap((size) => {
				const icon = {
					src: `/icons/icon-${size}.png?v=whale`,
					sizes: `${size}x${size}`,
					type: "image/png",
				};
				return [{ ...icon, purpose: "any" as const }, { ...icon, purpose: "maskable" as const }];
			}),
		],
	};
}
