// Рендер первого кадра в WebKit не должен ждать ни одного внешнего файла.
export const startupStyles = `
html { color-scheme: light; background: #fff; }
body { margin: 0; }
.loading-page {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	min-height: 100vh;
	min-height: 100dvh;
	color: #122638;
	background: #fff;
}
.loading-page .sr-only {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	white-space: nowrap;
	clip-path: inset(50%);
}
.loading-logo {
	display: block;
	width: 112px;
	aspect-ratio: 5 / 4;
	background: center / contain no-repeat url("/loader-whale.svg");
}

@media (prefers-reduced-motion: reduce) {
	.loading-logo {
		background-image: url("/whale.svg");
	}
}

.loading-name {
	margin: 0;
	color: #122638;
	font: 600 22px/1.25 -apple-system, Arial, sans-serif;
	letter-spacing: -0.04em;
}

.loading-retry {
	display: inline-flex;
	align-items: center;
	min-height: 44px;
	margin-top: 12px;
	padding: 0 14px;
	color: #175a87;
	font: 500 15px/1.4 -apple-system, Arial, sans-serif;
	text-decoration: underline;
	text-underline-offset: 3px;
}

/* Повтор доступен и при незагрузившемся JavaScript. */
.loading-logo ~ .loading-retry {
	animation: reveal-retry 0s 9s backwards;
}

@keyframes reveal-retry {
	from { visibility: hidden; }
	to { visibility: visible; }
}
`;
