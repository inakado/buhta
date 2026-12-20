"use client";

import "../../app/globals.css";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { signIn } from "../lib/api-client";

export function LoginForm() {
	const queryClient = useQueryClient();
	const [login, setLogin] = useState("");
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const mutation = useMutation({
		mutationFn: signIn,
		networkMode: "always",
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ["current-actor"] });
		},
	});

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!mutation.isPending) mutation.mutate({ login, password });
	}

	return (
		<main className="login-page">
			<section className="login-panel" aria-label="Вход в Бухта CRM">
				<h1>
					<span className="login-bay" aria-hidden="true" />
					Бухта
				</h1>
				<form
					onSubmit={handleSubmit}
					onChange={() => {
						if (mutation.isError) mutation.reset();
					}}
					aria-busy={mutation.isPending}
				>
					<div>
						<label htmlFor="login-username">Логин</label>
						<div className="login-control">
							<input
								id="login-username"
								autoComplete="username"
								autoCapitalize="none"
								spellCheck={false}
								enterKeyHint="next"
								name="username"
								onChange={(event) => setLogin(event.target.value)}
								readOnly={mutation.isPending}
								required
								type="text"
								value={login}
							/>
						</div>
					</div>
					<div>
						<label htmlFor="login-password">Пароль</label>
						<div className="login-control">
							<input
								id="login-password"
								autoComplete="current-password"
								autoCapitalize="none"
								spellCheck={false}
								enterKeyHint="go"
								name="password"
								onChange={(event) => setPassword(event.target.value)}
								readOnly={mutation.isPending}
								required
								type={showPassword ? "text" : "password"}
								value={password}
							/>
							<button
								aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
								aria-controls="login-password"
								onClick={() => setShowPassword((value) => !value)}
								type="button"
							>
								{showPassword ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
							</button>
						</div>
					</div>
					{mutation.isError && <p role="alert">{mutation.error.message}</p>}
					<button className="login-submit" disabled={mutation.isPending} type="submit">
						{mutation.isPending ? "Входим…" : "Войти"}
					</button>
				</form>
			</section>
		</main>
	);
}
