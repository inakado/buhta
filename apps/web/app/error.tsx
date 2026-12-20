"use client";

export default function AppError() {
	return (
		<main className="app-page loading-page">
			<div className="mobile-shell centered-shell loading-shell">
				<h1 className="loading-name">Не удалось открыть Бухту</h1>
				<a className="loading-retry" href="/?reload=1">Попробовать снова</a>
			</div>
		</main>
	);
}
