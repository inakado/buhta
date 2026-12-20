import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { signIn } from "../lib/api-client";
import { LoginForm } from "./LoginForm";

vi.mock("../lib/api-client", () => ({ signIn: vi.fn() }));

it("позволяет проверить пароль, исправить ошибку и войти через ту же форму", async () => {
	const client = new QueryClient();
	const invalidate = vi.spyOn(client, "invalidateQueries");
	vi.mocked(signIn).mockRejectedValueOnce(new Error("Неверный логин или пароль")).mockResolvedValueOnce(undefined);
	render(
		<QueryClientProvider client={client}>
			<LoginForm />
		</QueryClientProvider>,
	);
	const login = screen.getByLabelText("Логин");
	const password = screen.getByLabelText("Пароль");
	const submit = screen.getByRole("button", { name: "Войти" });
	expect(login.getAttribute("autocomplete")).toBe("username");
	expect(password.getAttribute("autocomplete")).toBe("current-password");
	fireEvent.change(login, { target: { value: "user" } });
	fireEvent.change(password, { target: { value: "example" } });
	fireEvent.click(screen.getByRole("button", { name: "Показать пароль" }));
	expect(password.getAttribute("type")).toBe("text");
	fireEvent.click(screen.getByRole("button", { name: "Скрыть пароль" }));
	expect(password.getAttribute("type")).toBe("password");
	expect(signIn).not.toHaveBeenCalled();
	fireEvent.click(submit);
	expect((await screen.findByRole("alert")).textContent).toBe("Неверный логин или пароль");
	fireEvent.change(password, { target: { value: "corrected" } });
	await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
	fireEvent.click(submit);
	await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["current-actor"] }));
	expect(signIn).toHaveBeenCalledTimes(2);
	expect(vi.mocked(signIn).mock.calls[1]?.[0]).toEqual({ login: "user", password: "corrected" });
});
