"use client";

export default function AppError() {
	return (
		<main className="loading-page">
			<h1 className="loading-name">Не удалось открыть Бухту</h1>
			<a className="loading-retry" href="/?reload=1">Попробовать снова</a>
		</main>
	);
}
