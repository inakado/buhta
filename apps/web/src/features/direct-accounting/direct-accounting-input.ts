import type {
	DirectAccountingExpenseInput,
	DirectAccountingReceiptInput,
	DirectAccountingSaleInput,
	DirectAccountingSalaryInput,
	DirectAccountingTransferInput,
} from "@buhta/shared";
import { DirectAccountingQuantityKgSchema, DirectAccountingUnitPriceCentsSchema } from "@buhta/shared";

export type DirectAccountingDraft = {
	productName: string;
	occurredOn: string;
	quantityKg: string;
	unitPriceRubles: string;
	amountRubles: string;
	periodFrom: string;
	periodTo: string;
	ratePercent: string;
};

export type DraftFieldError = {
	field: keyof DirectAccountingDraft;
	message: string;
};

export function parseSaleDraft(draft: DirectAccountingDraft, today: string): DirectAccountingSaleInput | DraftFieldError {
	const productName = normalizeProductName(draft.productName);
	if (!productName) return { field: "productName", message: "Укажите наименование." };
	if (!draft.occurredOn) return { field: "occurredOn", message: "Укажите дату продажи." };
	if (draft.occurredOn > today) return { field: "occurredOn", message: "Дата продажи не может быть в будущем." };

	const quantityKg = parseDecimal(draft.quantityKg, 3);
	if (quantityKg === null || quantityKg <= 0) return { field: "quantityKg", message: "Укажите количество больше нуля, максимум 3 знака после запятой." };
	if (!DirectAccountingQuantityKgSchema.safeParse(quantityKg).success) {
		return { field: "quantityKg", message: "Максимальное количество — 1 000 000 кг." };
	}
	const unitPriceCents = parseRublesToCents(draft.unitPriceRubles);
	if (unitPriceCents === null) return { field: "unitPriceRubles", message: "Введите цену, например 13 500,50." };
	if (unitPriceCents <= 0) return { field: "unitPriceRubles", message: "Цена должна быть больше нуля." };
	if (!DirectAccountingUnitPriceCentsSchema.safeParse(unitPriceCents).success) {
		return { field: "unitPriceRubles", message: "Максимальная цена за кг — 1 000 000 ₽." };
	}

	return { productName, soldOn: draft.occurredOn, quantityKg, unitPriceCents };
}

export function parseReceiptDraft(draft: DirectAccountingDraft, today: string): DirectAccountingReceiptInput | DraftFieldError {
	const productName = normalizeProductName(draft.productName);
	if (!productName) return { field: "productName", message: "Укажите наименование." };
	if (!draft.occurredOn) return { field: "occurredOn", message: "Укажите дату прихода." };
	if (draft.occurredOn > today) return { field: "occurredOn", message: "Дата прихода не может быть в будущем." };

	const quantityKg = parseDecimal(draft.quantityKg, 3);
	if (quantityKg === null || quantityKg <= 0) return { field: "quantityKg", message: "Укажите количество больше нуля, максимум 3 знака после запятой." };
	if (!DirectAccountingQuantityKgSchema.safeParse(quantityKg).success) {
		return { field: "quantityKg", message: "Максимальное количество — 1 000 000 кг." };
	}

	return { productName, receivedOn: draft.occurredOn, quantityKg };
}

export function parseExpenseDraft(draft: DirectAccountingDraft, today: string): DirectAccountingExpenseInput | DraftFieldError {
	const name = normalizeProductName(draft.productName);
	if (!name) return { field: "productName", message: "Укажите наименование." };
	if (!draft.occurredOn) return { field: "occurredOn", message: "Укажите дату затраты." };
	if (draft.occurredOn > today) return { field: "occurredOn", message: "Дата затраты не может быть в будущем." };

	const amountCents = parseAmount(draft.amountRubles);
	if (typeof amountCents !== "number") return amountCents;

	return { name, spentOn: draft.occurredOn, amountCents };
}

export function parseTransferDraft(draft: DirectAccountingDraft, today: string): DirectAccountingTransferInput | DraftFieldError {
	const comment = normalizeProductName(draft.productName);
	if (!comment) return { field: "productName", message: "Укажите, кому или зачем переданы средства." };
	if (comment.length > 240) return { field: "productName", message: "Комментарий должен быть не длиннее 240 символов." };
	if (!draft.occurredOn) return { field: "occurredOn", message: "Укажите дату передачи." };
	if (draft.occurredOn > today) return { field: "occurredOn", message: "Дата передачи не может быть в будущем." };

	const amountCents = parseAmount(draft.amountRubles);
	if (typeof amountCents !== "number") return amountCents;

	return { comment, transferredOn: draft.occurredOn, amountCents };
}

export function parseSalaryDraft(draft: DirectAccountingDraft, today: string): DirectAccountingSalaryInput | DraftFieldError {
	const employeeName = normalizeProductName(draft.productName);
	if (!employeeName) return { field: "productName", message: "Укажите имя и фамилию." };
	if (!draft.periodFrom) return { field: "periodFrom", message: "Укажите начало периода." };
	if (!draft.periodTo) return { field: "periodTo", message: "Укажите окончание периода." };
	if (draft.periodFrom > draft.periodTo) return { field: "periodTo", message: "Дата окончания должна быть не раньше даты начала." };
	if (draft.periodTo > today) return { field: "periodTo", message: "Период зарплаты не может заканчиваться в будущем." };

	const from = new Date(`${draft.periodFrom}T00:00:00.000Z`);
	const to = new Date(`${draft.periodTo}T00:00:00.000Z`);
	if (Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1 > 366) {
		return { field: "periodTo", message: "Период не должен быть больше 366 дней." };
	}

	const ratePercent = parseDecimal(draft.ratePercent, 2);
	if (ratePercent === null || ratePercent <= 0 || ratePercent > 100) {
		return { field: "ratePercent", message: "Укажите процент от 0,01 до 100." };
	}

	return { employeeName, periodFrom: draft.periodFrom, periodTo: draft.periodTo, rateBasisPoints: Math.round(ratePercent * 100) };
}

function normalizeProductName(value: string): string {
	return value.trim().replace(/\s+/g, " ");
}

function parseDecimal(value: string, fractionDigits: number): number | null {
	const normalized = value.trim().replace(",", ".");
	if (!new RegExp(`^\\d+(?:\\.\\d{1,${fractionDigits}})?$`).test(normalized)) return null;
	const parsed = Number(normalized);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseAmount(value: string): number | DraftFieldError {
	const cents = parseRublesToCents(value);
	if (cents === null) return { field: "amountRubles", message: "Введите сумму, например 1 250,50." };
	if (cents <= 0) return { field: "amountRubles", message: "Сумма должна быть больше нуля." };
	if (cents > 2_147_483_647) return { field: "amountRubles", message: "Максимальная сумма — 21 474 836,47 ₽." };
	return cents;
}

function parseRublesToCents(value: string): number | null {
	const trimmed = value.trim();
	if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(trimmed)) return null;
	const normalized = trimmed.replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
	const [rubles = "0", kopecks = ""] = normalized.split(".");
	const cents = Number(rubles) * 100 + Number(kopecks.padEnd(2, "0"));
	return Number.isSafeInteger(cents) ? cents : null;
}
