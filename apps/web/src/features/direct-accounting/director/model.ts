import type {
	DirectAccountingEntry,
	DirectAccountingSaleInput,
	DirectAccountingReceiptInput,
	DirectAccountingExpenseInput,
	DirectAccountingTransferInput,
	DirectAccountingStatisticsQuery,
} from "@buhta/shared";
import type { DirectAccountingDraft } from "../direct-accounting-input";
import { toUserErrorMessage } from "../../../lib/error-messages";
export type Entry = Exclude<DirectAccountingEntry, { kind: "salary" }>;
export type Kind = Entry["kind"];
export type Draft = DirectAccountingDraft;
export type Input =
	| DirectAccountingSaleInput
	| DirectAccountingReceiptInput
	| DirectAccountingExpenseInput
	| DirectAccountingTransferInput;
export type Range = { dateFrom: string; dateTo: string };
export type Choice =
	{ detailPeriod: "day" | "month" | "all"; dateFrom?: never; dateTo?: never } | (Range & { detailPeriod?: never });
export type Feedback = { row?: Entry; message: string; canUndo?: boolean; error?: string };
export type OpenEntry = (row: Entry, editing?: boolean) => void;
export type Undo = () => Promise<string | undefined>;
export type Change<T> = (value: T) => void;
export const nameOf = (e: Entry) => (e.kind === "expense" ? e.name : e.kind === "transfer" ? e.comment : e.productName);
const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Vladivostok" });
export const dayKey = (now = new Date()) => businessDate.format(now);
export const offset = (day: string, delta: number) =>
	new Date(Date.parse(day) + 86400000 * delta).toISOString().slice(0, 10);
export function period(choice: Choice, today: string): Range {
	if (choice.detailPeriod === undefined) return choice;
	return { dateFrom: choice.detailPeriod === "day" ? today : offset(today, -29), dateTo: today };
}
export const statisticsQuery = (choice: Choice, today: string): DirectAccountingStatisticsQuery =>
	choice.detailPeriod ? { anchorDate: today, detailPeriod: choice.detailPeriod } : choice;
export const within = (e: Entry, r: Range) => e.occurredOn >= r.dateFrom && e.occurredOn <= r.dateTo;
// Для предварительного расчёта переводим кг в граммы. Итог сохранённой продажи приходит от API.
export const total = (kg: number, price: number) =>
	Number((BigInt(Math.round(kg * 1000)) * BigInt(price) + 500n) / 1000n);
export const messageOf = (e: unknown) => toUserErrorMessage(e instanceof Error ? e.message : undefined);
