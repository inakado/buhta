import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api-client";
import { DirectorWorkspace } from "./DirectorWorkspace";
import { Graph } from "./chart";
import { dayKey, period, total } from "./model";
import { dateRange, journalDayKey } from "./ui";

vi.mock("../../../lib/api-client", async (importOriginal) => ({
	ApiClientError: (await importOriginal<typeof api>()).ApiClientError,
	createDirectAccountingSale: vi.fn(),
	createIdempotencyKey: vi.fn(),
	deleteDirectAccountingSale: vi.fn(),
	deleteDirectAccountingReceipt: vi.fn(),
	deleteDirectAccountingExpense: vi.fn(),
	deleteDirectAccountingTransfer: vi.fn(),
	getDirectAccountingStatistics: vi.fn(),
	listDirectAccountingEntries: vi.fn(),
	listDirectAccountingSuggestions: vi.fn(),
}));

function mount(tab: "home" | "ledger", online = true) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(
		<QueryClientProvider client={client}>
			<DirectorWorkspace userId="director" online={online} tab={tab} setTab={vi.fn()} tools={null} />
		</QueryClientProvider>,
	);
}

function field(key: string) {
	return document.querySelector<HTMLInputElement>(`.entry-form [name="${key}"]`)!;
}
function enter(key: string, value: string) {
	fireEvent.change(field(key), { target: { value } });
}
function fillSale() {
	enter("productName", "Кета");
	enter("quantityKg", "2,5");
	enter("unitPriceRubles", "401,33");
}
function press(name: string) {
	fireEvent.click(screen.getByRole("button", { name }));
}
const today = dayKey();
const input = { productName: "Кета", soldOn: today, quantityKg: 2.5, unitPriceCents: 40133 };
const sale = {
	...input,
	id: "sale-id",
	totalCents: 100333,
	createdAt: new Date(0).toISOString(),
	updatedAt: new Date(0).toISOString(),
};

describe("Рабочее место директора", () => {
	beforeEach(() => {
		vi.mocked(api.listDirectAccountingEntries).mockResolvedValue({ entries: [] });
		vi.mocked(api.listDirectAccountingSuggestions).mockResolvedValue({ suggestions: [] });
		vi.mocked(api.createIdempotencyKey).mockReturnValue("unique-request-key");
		vi.mocked(api.createDirectAccountingSale).mockResolvedValue({ sale });
		vi.mocked(api.deleteDirectAccountingSale).mockResolvedValue(undefined);
	});
	afterEach(() => {
		vi.resetAllMocks();
		vi.unstubAllGlobals();
	});

	it("после поворота телефона листает график с первого нажатия и сохраняет выбранные ряды", () => {
		const media = Object.assign(new EventTarget(), { matches: true });
		vi.stubGlobal("matchMedia", () => media);
		const graph = (dateTo: string) => (
			<Graph entries={[]} range={{ dateFrom: "2026-01-01", dateTo }} shown journal={vi.fn()} />
		);
		const { rerender } = render(graph("2026-03-31"));
		press("Денежные операции");
		press("Затраты");
		fireEvent.change(screen.getByLabelText("Шаг графика"), { target: { value: "day" } });
		for (let i = 0; i < 6; i++) press("Раньше");
		expect(screen.getByText(dateRange("2026-01-01", "2026-01-06"))).toBeTruthy();

		act(() => {
			media.matches = false;
			media.dispatchEvent(new Event("change"));
		});
		expect(screen.getByText(dateRange("2026-01-01", "2026-01-28"))).toBeTruthy();
		press("Позже");
		expect(screen.getByText(dateRange("2026-01-29", "2026-02-28"))).toBeTruthy();

		rerender(graph("2026-03-01"));
		expect(screen.getByLabelText<HTMLSelectElement>("Шаг графика").value).toBe("week");
		expect(screen.getByRole("button", { name: "Затраты", pressed: true })).toBeTruthy();
	});

	it("сохраняет один раз, очищает только активную форму, возвращает данные при отмене", async () => {
		mount("ledger");
		press("Приход");
		enter("productName", "Нерка");
		press("Продажа");
		fillSale();
		const form = field("quantityKg").form!;
		fireEvent.submit(form);
		fireEvent.submit(form);
		const undo = await screen.findByRole("button", { name: "Отменить" });
		expect(api.createDirectAccountingSale).toHaveBeenCalledTimes(1);
		expect(api.createDirectAccountingSale).toHaveBeenCalledWith(input, "unique-request-key");
		expect(field("productName").value).toBe("");
		fireEvent.click(undo);
		await waitFor(() => expect(field("productName").value).toBe("Кета"));
		expect(field("quantityKg").value).toBe("2,5");
		expect(field("unitPriceRubles").value).toBe("401,33");
		expect(api.deleteDirectAccountingSale).toHaveBeenCalledWith(sale.id);
		press("Приход");
		expect(field("productName").value).toBe("Нерка");
	});

	it("повторяет прерванную отправку с прежним ключом, при отмене не затирает новый ввод", async () => {
		vi.mocked(api.createDirectAccountingSale).mockRejectedValueOnce(new Error("Failed to fetch"));
		mount("ledger");
		fillSale();
		press("Добавить продажу");
		fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
		const undo = await screen.findByRole("button", { name: "Отменить" });
		expect(api.createIdempotencyKey).toHaveBeenCalledTimes(1);
		expect(api.createDirectAccountingSale).toHaveBeenCalledTimes(2);
		expect(api.createDirectAccountingSale).toHaveBeenNthCalledWith(2, input, "unique-request-key");
		enter("productName", "Форель");
		fireEvent.click(undo);
		await screen.findByText(/Новый ввод сохранён/);
		expect(field("productName").value).toBe("Форель");
	});

	it("заканчивает повтор после подтверждения сервером и выдаёт новый ключ для новой продажи", async () => {
		vi.mocked(api.createIdempotencyKey).mockReturnValueOnce("first").mockReturnValueOnce("second");
		vi.mocked(api.createDirectAccountingSale)
			.mockRejectedValueOnce(new Error("Failed to fetch"))
			.mockRejectedValueOnce(new api.ApiClientError("Эта операция уже была сохранена", 409));
		mount("ledger");
		fillSale();
		press("Добавить продажу");
		fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
		await screen.findByText(/Запись уже сохранена/);
		expect(field("productName").value).toBe("");
		expect(api.createDirectAccountingSale).toHaveBeenNthCalledWith(2, input, "first");
		fillSale();
		press("Добавить продажу");
		await screen.findByRole("button", { name: "Отменить" });
		expect(api.createDirectAccountingSale).toHaveBeenNthCalledWith(3, input, "second");
	});

	it("блокирует отправку без сети", () => {
		mount("ledger", false);
		fillSale();
		expect(screen.getByRole<HTMLButtonElement>("button", { name: "Добавить продажу" }).disabled).toBe(true);
		fireEvent.submit(field("quantityKg").form!);
		expect(api.createDirectAccountingSale).not.toHaveBeenCalled();
	});

	it("скрывает только нулевые остатки, находит нулевой товар и сохраняет поиск при смене периода", async () => {
		const selection = {
			dateFrom: today,
			dateTo: today,
			quantityKg: 1.001,
			receivedQuantityKg: 2,
			balanceQuantityKg: 0.999,
			revenueCents: 1001,
			expensesCents: 0,
			transfersCents: 0,
			salariesCents: 0,
		};
		vi.mocked(api.getDirectAccountingStatistics).mockResolvedValue({
			filters: {
				dateFrom: today,
				dateTo: today,
				anchorDate: today,
				timezone: "Asia/Vladivostok",
				detailPeriod: "day",
			},
			selection,
			totals: { day: selection, week: selection, month: selection },
			byProduct: [
				{ productName: "Кета", receivedQuantityKg: 1, quantityKg: 0, balanceQuantityKg: 1, revenueCents: 0 },
				{
					productName: "Форель",
					receivedQuantityKg: 0,
					quantityKg: 0.001,
					balanceQuantityKg: -0.001,
					revenueCents: 1,
				},
				{
					productName: "Нерка",
					receivedQuantityKg: 1,
					quantityKg: 1,
					balanceQuantityKg: 0,
					revenueCents: 1000,
				},
			],
		});
		mount("home");
		await screen.findByText("2 из 3");
		expect(screen.queryByText("Нерка")).toBeNull();
		expect(screen.getByText("Расхождение")).toBeTruthy();
		press("Поиск товара");
		const search = screen.getByPlaceholderText("Найти товар");
		fireEvent.change(search, { target: { value: "нерк" } });
		expect(screen.getByText("Нерка")).toBeTruthy();
		press("Сегодня");
		await waitFor(() => expect(api.getDirectAccountingStatistics).toHaveBeenCalledTimes(2));
		await screen.findByRole("rowheader", { name: "Нерка" });
		expect(screen.getByDisplayValue("нерк")).toBeTruthy();
		fireEvent.change(search, { target: { value: "" } });
		expect(screen.queryByText("Нерка")).toBeNull();
		fireEvent.click(screen.getByLabelText("Только расхождения"));
		expect(screen.queryByText("Кета")).toBeNull();
		expect(screen.getByText("Форель")).toBeTruthy();
	});
});

describe("Календарь и суммы", () => {
	it("переключает сутки по Владивостоку и считает 30 дней включительно", () => {
		expect(dayKey(new Date("2026-12-31T13:59:59Z"))).toBe("2026-12-31");
		expect(dayKey(new Date("2026-12-31T14:00:00Z"))).toBe("2027-01-01");
		expect(period({ detailPeriod: "month" }, "2027-01-01")).toEqual({
			dateFrom: "2026-12-03",
			dateTo: "2027-01-01",
		});
		expect(journalDayKey("вчера", "2027-01-01")).toBe("2026-12-31");
	});
	it("различает восьмое и восемнадцатое, учитывает год", () => {
		expect(journalDayKey("8 дек")).toBe("-12-08");
		expect("2026-12-18".endsWith(journalDayKey("8.12"))).toBe(false);
		expect(journalDayKey("18 декабря 2026")).toBe("2026-12-18");
	});
	it("округляет половину копейки вверх с точностью до грамма", () => {
		expect(total(2.5, 40133)).toBe(100333);
		expect(total(0.001, 500)).toBe(1);
		expect(total(0.001, 499)).toBe(0);
	});
});
