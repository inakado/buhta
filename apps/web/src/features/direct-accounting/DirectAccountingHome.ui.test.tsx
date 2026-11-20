import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DirectAccountingHome } from "./DirectAccountingHome";
import {
	createDirectAccountingExpense,
	createDirectAccountingReceipt,
	createDirectAccountingSale,
	createDirectAccountingSalary,
	createDirectAccountingTransfer,
	deleteDirectAccountingSale,
	getDirectAccountingStatistics,
	listDirectAccountingEntries,
	listDirectAccountingSuggestions,
	updateDirectAccountingSale,
} from "../../lib/api-client";

const salaryVisibility = vi.hoisted(() => ({ override: undefined as boolean | undefined }));

vi.mock("../../lib/direct-accounting-visibility", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../lib/direct-accounting-visibility")>();
	return {
		get DIRECT_ACCOUNTING_SALARY_VISIBLE() {
			return salaryVisibility.override ?? actual.DIRECT_ACCOUNTING_SALARY_VISIBLE;
		},
	};
});

vi.mock("../../lib/api-client", () => ({
	createDirectAccountingExpense: vi.fn(),
	createDirectAccountingReceipt: vi.fn(),
	createDirectAccountingSale: vi.fn(),
	createDirectAccountingSalary: vi.fn(),
	createDirectAccountingTransfer: vi.fn(),
	deleteDirectAccountingExpense: vi.fn(),
	deleteDirectAccountingReceipt: vi.fn(),
	deleteDirectAccountingSale: vi.fn(),
	deleteDirectAccountingSalary: vi.fn(),
	deleteDirectAccountingTransfer: vi.fn(),
	listDirectAccountingEntries: vi.fn(),
	listDirectAccountingSuggestions: vi.fn(),
	getDirectAccountingStatistics: vi.fn(),
	updateDirectAccountingExpense: vi.fn(),
	updateDirectAccountingReceipt: vi.fn(),
	updateDirectAccountingSale: vi.fn(),
	updateDirectAccountingSalary: vi.fn(),
	updateDirectAccountingTransfer: vi.fn(),
}));

const sale = {
	kind: "sale" as const,
	id: "sale1",
	productName: "Икра кеты",
	occurredOn: "2026-09-08",
	quantityKg: 2.5,
	unitPriceCents: 120_000,
	totalCents: 300_000,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

const saleResponse = {
	id: sale.id,
	productName: sale.productName,
	soldOn: sale.occurredOn,
	quantityKg: sale.quantityKg,
	unitPriceCents: sale.unitPriceCents,
	totalCents: sale.totalCents,
	createdAt: sale.createdAt,
	updatedAt: sale.updatedAt,
};

const receipt = {
	kind: "receipt" as const,
	id: "receipt1",
	productName: "Приход кеты",
	occurredOn: "2026-09-03",
	quantityKg: 300,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

const expense = {
	kind: "expense" as const,
	id: "expense1",
	name: "Доставка",
	occurredOn: "2026-09-02",
	amountCents: 25_000,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

const transfer = {
	kind: "transfer" as const,
	id: "transfer1",
	comment: "Ивану на закупку",
	occurredOn: "2026-09-01",
	amountCents: 50_000,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

const salary = {
	kind: "salary" as const,
	id: "salary1",
	employeeName: "Иван Петров",
	periodFrom: "2026-09-01",
	periodTo: "2026-09-08",
	occurredOn: "2026-09-08",
	rateBasisPoints: 500,
	baseRevenueCents: 1_000_000,
	amountCents: 50_000,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

afterEach(() => {
	salaryVisibility.override = undefined;
	vi.clearAllMocks();
});

describe("DirectAccountingHome", () => {
	it("opens a ledger row for inline correction", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [sale] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [sale.productName] });
		vi.mocked(updateDirectAccountingSale).mockResolvedValue({ sale: { ...saleResponse, unitPriceCents: 130_000 } });

		renderHome();
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Черновик продажи" } });
		fireEvent.click(await screen.findByRole("button", { name: /Икра кеты/ }));
		expect(screen.getByText("Исправление продажи")).toBeTruthy();
		await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Наименование")));
		expect(screen.getByRole("button", { name: "Удалить продажу" }).textContent).toContain("Удалить");
		fireEvent.change(screen.getByLabelText("Цена за кг, ₽"), { target: { value: "1300" } });
		fireEvent.click(screen.getByRole("button", { name: "Сохранить изменения" }));

		await waitFor(() => {
			expect(updateDirectAccountingSale).toHaveBeenCalledWith("sale1", {
				productName: "Икра кеты",
				soldOn: "2026-09-08",
				quantityKg: 2.5,
				unitPriceCents: 130_000,
			});
		});
		expect(await screen.findByText("Запись обновлена")).toBeTruthy();
		expect(screen.getByDisplayValue("Черновик продажи")).toBeTruthy();
	});

	it("creates a decimal-kilogram sale", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(createDirectAccountingSale).mockImplementation(async (input) => ({
			sale: { ...saleResponse, ...input, totalCents: Math.round(input.quantityKg * input.unitPriceCents) },
		}));

		renderHome();
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Икра кеты" } });
		fireEvent.change(screen.getByLabelText("Количество, кг"), { target: { value: "2,5" } });
		const price = screen.getByLabelText("Цена за кг, ₽");
		fireEvent.change(price, { target: { value: "13 50" } });
		fireEvent.click(screen.getByRole("button", { name: "Добавить продажу" }));
		const error = screen.getByRole("alert");
		expect(error.textContent).toContain("Введите цену");
		expect(price.getAttribute("aria-describedby")).toBe(error.id);
		expect(document.activeElement).toBe(price);
		expect(createDirectAccountingSale).not.toHaveBeenCalled();

		fireEvent.change(price, { target: { value: "13 500,16" } });
		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.getByText("33\u00a0750,40\u00a0₽", { normalizer: (text) => text })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Добавить продажу" }));

		await waitFor(() => {
			expect(createDirectAccountingSale).toHaveBeenCalledWith(expect.objectContaining({
				productName: "Икра кеты",
				quantityKg: 2.5,
				unitPriceCents: 1_350_016,
			}));
		});
		expect(deleteDirectAccountingSale).not.toHaveBeenCalled();
		expect(await screen.findByText("Продажа добавлена")).toBeTruthy();
		expect(screen.getByRole("button", { name: "30 дней" }).getAttribute("aria-pressed")).toBe("true");
		expect(screen.queryByRole("button", { name: "Показать запись" })).toBeNull();
	});

	it("creates a backdated receipt without asking for a price", async () => {
		vi.mocked(listDirectAccountingEntries).mockImplementation(async (query) => ({
			entries: query.dateFrom === receipt.occurredOn ? [receipt] : [],
		}));
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(createDirectAccountingReceipt).mockResolvedValue({ receipt: {
			id: "receipt1",
			productName: "Икра кеты",
			receivedOn: "2026-09-03",
			quantityKg: 300,
			createdAt: new Date(0).toISOString(),
			updatedAt: new Date(0).toISOString(),
		} });

		renderHome();
		fireEvent.click(screen.getByRole("button", { name: "Сегодня" }));
		fireEvent.click(screen.getByRole("button", { name: "Приход" }));
		expect(screen.queryByLabelText("Цена за кг, ₽")).toBeNull();
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Икра кеты" } });
		const today = (screen.getByLabelText("Дата") as HTMLInputElement).value;
		fireEvent.change(screen.getByLabelText("Дата"), { target: { value: "2026-09-03" } });
		expect(screen.getByText("03.09.2026")).toBeTruthy();
		fireEvent.change(screen.getByLabelText("Количество, кг"), { target: { value: "300" } });
		fireEvent.click(screen.getByRole("button", { name: "Добавить приход" }));

		await waitFor(() => expect(createDirectAccountingReceipt).toHaveBeenCalledWith({
			productName: "Икра кеты",
			receivedOn: "2026-09-03",
			quantityKg: 300,
		}));
		const showSaved = await screen.findByRole("button", { name: "Показать запись" });
		await waitFor(() => expect(showSaved).toHaveProperty("disabled", false));
		expect(screen.getByRole("button", { name: "Сегодня" }).getAttribute("aria-pressed")).toBe("true");
		expect(screen.getByLabelText("Дата")).toHaveProperty("value", today);
		fireEvent.click(showSaved);
		const row = await screen.findByRole("button", { name: /Приход кеты/ });
		expect(document.activeElement).toBe(row);
	});

	it("keeps independent drafts when switching operation types", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });

		renderHome();
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Икра кеты" } });
		fireEvent.change(screen.getByLabelText("Количество, кг"), { target: { value: "2,5" } });
		fireEvent.change(screen.getByLabelText("Цена за кг, ₽"), { target: { value: "13 500" } });
		fireEvent.click(screen.getByRole("button", { name: "Приход" }));
		expect(screen.getByLabelText("Наименование")).toHaveProperty("value", "");
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Икра горбуши" } });
		fireEvent.click(screen.getByRole("button", { name: "Продажа" }));
		expect(screen.getByLabelText("Наименование")).toHaveProperty("value", "Икра кеты");
		expect(screen.getByLabelText("Количество, кг")).toHaveProperty("value", "2,5");
		expect(screen.getByLabelText("Цена за кг, ₽")).toHaveProperty("value", "13 500");
		fireEvent.click(screen.getByRole("button", { name: "Приход" }));
		expect(screen.getByLabelText("Наименование")).toHaveProperty("value", "Икра горбуши");
	});

	it("filters the ledger and names it by the selected operation type", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [sale, receipt, expense, transfer, salary] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });

		renderHome();
		expect(await screen.findByRole("heading", { name: "Продажи" })).toBeTruthy();
		const totalLabel = await screen.findByText("Итого ·");
		const saleRow = screen.getByRole("button", { name: /Икра кеты/ });
		expect(totalLabel.textContent).toBe("Итого · 1 операция");
		expect(totalLabel.compareDocumentPosition(saleRow)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		expect(screen.queryByText(receipt.productName)).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Приход" }));
		expect(screen.getByRole("heading", { name: "Приходы" })).toBeTruthy();
		expect(screen.getByText("Новый приход")).toBeTruthy();
		expect(screen.getByText("1 операция")).toBeTruthy();
		expect(screen.getByText(receipt.productName)).toBeTruthy();
		expect(screen.getByText("300 кг")).toBeTruthy();
		expect(screen.queryByText(sale.productName)).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Затраты" }));
		expect(screen.getByRole("heading", { name: "Затраты" })).toBeTruthy();
		expect(screen.getByText("Новая затрата")).toBeTruthy();
		expect(screen.getByText("1 операция")).toBeTruthy();
		expect(screen.getByText(expense.name)).toBeTruthy();
		expect(screen.getAllByText("250 ₽")).toHaveLength(2);
		expect(screen.queryByLabelText("Количество, кг")).toBeNull();
		expect(screen.queryByLabelText("Цена за кг, ₽")).toBeNull();

		expect(screen.queryByRole("button", { name: "Зарплата" })).toBeNull();
		expect(screen.queryByText(salary.employeeName)).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Передача" }));
		expect(screen.getByRole("heading", { name: "Передачи" })).toBeTruthy();
		expect(screen.getByText("Новая передача средств")).toBeTruthy();
		expect(screen.getByText("1 операция")).toBeTruthy();
		expect(screen.getByText(transfer.comment)).toBeTruthy();
		expect(screen.getAllByText("500 ₽")).toHaveLength(2);
		expect(screen.getByLabelText("Кому / комментарий")).toBeTruthy();
		expect(screen.queryByLabelText("Количество, кг")).toBeNull();
		expect(screen.queryByLabelText("Цена за кг, ₽")).toBeNull();
	});

	it("shows all ledger entries without a date range", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [sale] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });

		renderHome();
		fireEvent.click(screen.getByRole("button", { name: "Всего" }));

		expect(await screen.findByRole("heading", { name: "Продажи" })).toBeTruthy();
		expect(screen.getByRole("button", { name: /Все даты/ })).toBeTruthy();
		await waitFor(() => expect(listDirectAccountingEntries).toHaveBeenCalledWith({ all: true }));
	});

	it("creates a backdated expense with an amount only", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(createDirectAccountingExpense).mockResolvedValue({ expense: {
			id: expense.id,
			name: expense.name,
			spentOn: expense.occurredOn,
			amountCents: expense.amountCents,
			createdAt: expense.createdAt,
			updatedAt: expense.updatedAt,
		} });

		renderHome();
		fireEvent.click(screen.getByRole("button", { name: "Затраты" }));
		fireEvent.change(screen.getByLabelText("Наименование"), { target: { value: "Доставка" } });
		fireEvent.change(screen.getByLabelText("Дата"), { target: { value: "2026-09-02" } });
		fireEvent.change(screen.getByLabelText("Сумма, ₽"), { target: { value: "250" } });
		fireEvent.click(screen.getByRole("button", { name: "Добавить затрату" }));

		await waitFor(() => expect(createDirectAccountingExpense).toHaveBeenCalledWith({
			name: "Доставка",
			spentOn: "2026-09-02",
			amountCents: 25_000,
		}));
	});

	it("creates a backdated transfer with a comment and amount", async () => {
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(createDirectAccountingTransfer).mockResolvedValue({ transfer: {
			id: transfer.id,
			comment: transfer.comment,
			transferredOn: transfer.occurredOn,
			amountCents: transfer.amountCents,
			createdAt: transfer.createdAt,
			updatedAt: transfer.updatedAt,
		} });

		renderHome();
		fireEvent.click(screen.getByRole("button", { name: "Передача" }));
		fireEvent.change(screen.getByLabelText("Кому / комментарий"), { target: { value: transfer.comment } });
		fireEvent.change(screen.getByLabelText("Дата"), { target: { value: transfer.occurredOn } });
		fireEvent.change(screen.getByLabelText("Сумма, ₽"), { target: { value: "500" } });
		fireEvent.click(screen.getByRole("button", { name: "Добавить передачу" }));

		await waitFor(() => expect(createDirectAccountingTransfer).toHaveBeenCalledWith({
			comment: transfer.comment,
			transferredOn: transfer.occurredOn,
			amountCents: transfer.amountCents,
		}));
	});

	it("previews and saves salary from period revenue", async () => {
		salaryVisibility.override = true;
		vi.mocked(listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(getDirectAccountingStatistics).mockResolvedValue({ selection: { revenueCents: 1_000_000 } } as never);
		vi.mocked(createDirectAccountingSalary).mockResolvedValue({ salary: {
			id: salary.id,
			employeeName: salary.employeeName,
			periodFrom: salary.periodFrom,
			periodTo: salary.periodTo,
			rateBasisPoints: salary.rateBasisPoints,
			baseRevenueCents: salary.baseRevenueCents,
			amountCents: salary.amountCents,
			createdAt: salary.createdAt,
			updatedAt: salary.updatedAt,
		} });

		renderHome();
		fireEvent.click(screen.getByRole("button", { name: "Зарплата" }));
		fireEvent.change(screen.getByLabelText("Имя и фамилия"), { target: { value: salary.employeeName } });
		fireEvent.change(screen.getByLabelText("Начало"), { target: { value: salary.periodFrom } });
		fireEvent.change(screen.getByLabelText("Окончание"), { target: { value: salary.periodTo } });
		fireEvent.change(screen.getByLabelText("Процент"), { target: { value: "5" } });
		expect(await screen.findByText("500 ₽")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Рассчитать зарплату" }));

		await waitFor(() => expect(createDirectAccountingSalary).toHaveBeenCalledWith({
			employeeName: salary.employeeName,
			periodFrom: salary.periodFrom,
			periodTo: salary.periodTo,
			rateBasisPoints: 500,
		}));
	});
});

function renderHome() {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(
		<QueryClientProvider client={queryClient}>
			<DirectAccountingHome online />
		</QueryClientProvider>,
	);
}
