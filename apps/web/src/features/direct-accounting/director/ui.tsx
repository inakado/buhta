import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
	CalendarDays,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Search,
	X,
	ShoppingCart,
	PackagePlus,
	ReceiptText,
	HandCoins,
	ArrowLeft,
	ArrowUp,
} from "lucide-react";
import { DateRangePickerPanel } from "../../../ui/DateRangePickerPanel";
import { formatGroupedRubles } from "../../../lib/money-format";
import { dayKey, period, offset, type Choice, type Change, type Entry, type Kind, type Range } from "./model";
import { useAccounting } from "./accounting";

export const kinds = {
	sale: {
		label: "Продажа",
		title: "Новая продажа",
		add: "Добавить продажу",
		plural: "Продажи",
		success: "Продажа добавлена",
		icon: ShoppingCart,
	},
	receipt: {
		label: "Приход",
		title: "Новый приход",
		add: "Добавить приход",
		plural: "Приходы",
		success: "Приход добавлен",
		icon: PackagePlus,
	},
	expense: {
		label: "Затраты",
		title: "Новая затрата",
		add: "Добавить затрату",
		plural: "Затраты",
		success: "Затрата добавлена",
		icon: ReceiptText,
	},
	transfer: {
		label: "Передача",
		title: "Новая передача",
		add: "Добавить передачу",
		plural: "Передачи",
		success: "Передача добавлена",
		icon: HandCoins,
	},
};
export const label = (k: Kind) => (k === "expense" ? "Затрата" : kinds[k].label);
export const money = formatGroupedRubles;
const weights = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
export const kg = (n: number) => weights.format(n) + " кг";
export const value = (e: Entry) =>
	e.kind === "receipt"
		? "+" + kg(e.quantityKg)
		: e.kind === "sale"
			? money(e.totalCents)
			: "−" + money(e.amountCents);
export const plural = (n: number, words = ["операция", "операции", "операций"]) =>
	String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
	" " +
	words[n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2];
// Одинаковая ширина колонки даты в WebKit и Chromium, включая март и сентябрь.
const months = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
export const date = (d: string) => Number(d.slice(-2)) + " " + months[Number(d.slice(5, 7)) - 1];
export const numeric = (d: string) => d.split("-").reverse().join(".");
const monthWords = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
// Сопоставляем календарный день целиком, чтобы «8 дек» не находило «18 дек».
export function journalDayKey(text: string, today = dayKey()) {
	if (text === "сегодня") return today;
	if (text === "вчера") return offset(today, -1);
	if (/^\d{4}-\d\d-\d\d$/.test(text)) return text;
	const parts = /^(\d{1,2})(?:\.(\d{1,2})| ([а-яё]+)\.?)(?:[. ](\d{4}))?$/u.exec(text);
	if (!parts) return "";
	const [, d = "", m, word, y] = parts;
	const month = m ? Number(m) : months.findIndex((abbr, i) => abbr === word || monthWords[i] === word) + 1;
	if (!month || month > 12 || +d < 1 || +d > 31) return "";
	return (y || "") + "-" + String(month).padStart(2, "0") + "-" + d.padStart(2, "0");
}
export function dateRange(from: string, to: string) {
	const today = dayKey();
	if (from === to) return from.slice(0, 4) === today.slice(0, 4) ? date(from) : numeric(from);
	const sameYear = from.slice(0, 4) === to.slice(0, 4);
	const years = !sameYear || to.slice(0, 4) !== today.slice(0, 4);
	return (
		(from.slice(0, 7) === to.slice(0, 7) ? Number(from.slice(-2)) : date(from)) +
		(!sameYear ? " " + from.slice(0, 4) : "") +
		" – " +
		date(to) +
		(years ? " " + to.slice(0, 4) : "")
	);
}
export const month: Choice = { detailPeriod: "month" };
export function Period({ choice, onChange }: { choice: Choice; onChange: Change<Choice> }) {
	const { today } = useAccounting();
	const [open, setOpen] = useState(false),
		[range, setRange] = useState<Range>(() => period(choice, today)),
		[error, setError] = useState("");
	const { dateFrom: a, dateTo: b } = period(choice, today);
	const compact = useNarrow(374);
	const narrow = useNarrow(760);
	const years = choice.detailPeriod !== "all" && a !== b && [a, b].some((d) => d.slice(0, 4) !== today.slice(0, 4));
	const full = choice.detailPeriod === "all" ? "Все даты" : dateRange(a, b);
	const short = (d: string) => numeric(d).slice(0, 6) + d.slice(2, 4);
	const summary =
		years && narrow
			? short(a) + "–" + short(b)
			: compact && choice.detailPeriod !== "all" && a !== b
				? numeric(a).slice(0, 5) + "–" + numeric(b).slice(0, 5)
				: full;
	function toggle(next: boolean) {
		if (next) {
			setRange(period(choice.detailPeriod === "all" ? month : choice, today));
			setError("");
		}
		setOpen(next);
	}
	function apply() {
		const from = range.dateFrom,
			to = range.dateTo || from;
		if (!from || from > to || to > today || offset(from, 365) < to)
			return setError(
				!from
					? "Выберите начало периода."
					: from > to
						? "Конец периода раньше начала."
						: to > today
							? "Будущую дату выбрать нельзя."
							: "Выберите не больше 366 дней.",
			);
		onChange({ dateFrom: from, dateTo: to });
		setOpen(false);
	}
	return (
		<div className="period" data-years={years || undefined}>
			<div role="group" aria-label="Период" className="segments">
				{Object.entries({ day: "Сегодня", month: "30 дней", all: "Всего" }).map(([key, text]) => (
					<button
						key={key}
						type="button"
						onClick={() => onChange({ detailPeriod: key as "day" | "month" | "all" })}
						aria-pressed={choice.detailPeriod === key}
					>
						{text}
					</button>
				))}
			</div>
			<Popover.Root open={open} onOpenChange={toggle}>
				<Popover.Trigger
					aria-label={"Выбрать период, " + summary}
					aria-description={full === summary ? undefined : full}
					title={full === summary ? undefined : full}
					className="pick-range"
					data-custom={!!choice.dateFrom}
				>
					<CalendarDays size={16} />
					<span>{summary}</span>
					<ChevronDown size={14} />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Content
						className="director-dashboard-period-picker direct-accounting-period-picker new-range"
						aria-label="Выбор периода"
						align="end"
						collisionPadding={8}
						sideOffset={6}
					>
						<strong>
							{range.dateFrom && range.dateTo && range.dateFrom <= range.dateTo
								? dateRange(range.dateFrom, range.dateTo)
								: "Один день или диапазон"}
						</strong>
						<DateRangePickerPanel
							ariaLabel="Календарь учёта"
							{...range}
							error={error}
							maxDate={today}
							maxDays={366}
							onChange={(r) => {
								setRange(r);
								setError("");
							}}
						/>
						<div className="director-dashboard-period-actions">
							<Popover.Close>Отмена</Popover.Close>
							<button onClick={apply}>Показать</button>
						</div>
					</Popover.Content>
				</Popover.Portal>
			</Popover.Root>
		</div>
	);
}
export function SearchBox({
	query,
	onChange,
	placeholder,
}: {
	query: string;
	onChange: Change<string>;
	placeholder: string;
}) {
	const ref = useRef<HTMLInputElement>(null);
	return (
		<div className="find">
			<Search size={16} />
			<input
				ref={ref}
				role="searchbox"
				enterKeyHint="search"
				aria-label={placeholder}
				autoComplete="off"
				placeholder={placeholder}
				value={query}
				onChange={(e) => onChange(e.target.value)}
			/>
			{query && (
				<button
					aria-label="Очистить поиск"
					onClick={() => {
						onChange("");
						ref.current?.focus();
					}}
				>
					<X size={16} />
				</button>
			)}
		</div>
	);
}
type BatchProps = { rows: Entry[]; limit: number; jumpTo: Change<number> };
function BatchMenu({ rows, end, limit, jumpTo }: BatchProps & { end: number }) {
	const [open, setOpen] = useState(false);
	const chosen = useRef(false);
	return (
		<Popover.Root
			open={open}
			onOpenChange={(next) => {
				chosen.current = false;
				setOpen(next);
			}}
		>
			<Popover.Trigger
				className="batch-trigger"
				aria-label={"Перейти по датам, показано " + end + " из " + rows.length}
			>
				<CalendarDays size={15} />
				<span role="status">
					{end} из {rows.length}
				</span>
			</Popover.Trigger>
			{open && (
				<Popover.Portal>
					<Popover.Content
						align="start"
						side="top"
						sideOffset={6}
						collisionPadding={12}
						aria-label="Перейти по датам"
						className="batch-menu"
						onCloseAutoFocus={(event) => {
							if (chosen.current) event.preventDefault();
						}}
					>
						<div>
							Перейти по датам
							<Popover.Close aria-label="Закрыть">
								<X size={16} />
							</Popover.Close>
						</div>
						<div>
							{Array.from({ length: Math.ceil(rows.length / limit) }, (_, i) => {
								const first = i * limit,
									last = Math.min(first + limit, rows.length) - 1;
								const from = rows[last]!.occurredOn,
									to = rows[first]!.occurredOn;
								const dates = dateRange(from, to);
								return (
									<button
										key={i}
										onClick={() => {
											chosen.current = true;
											setOpen(false);
											jumpTo(i);
										}}
									>
										{dates}
										<span>
											{first + 1}–{last + 1}
										</span>
									</button>
								);
							})}
						</div>
					</Popover.Content>
				</Popover.Portal>
			)}
		</Popover.Root>
	);
}
export function Pager({
	page,
	limit,
	rows,
	go,
	mobile,
	more,
	top,
	jumpTo,
}: BatchProps & { page: number; go: Change<number>; mobile: boolean; more: () => void; top: () => void }) {
	const total = rows.length;
	const count = Math.ceil(total / limit);
	if (count <= 1) return null;
	const end = Math.min((page + 1) * limit, total);
	if (mobile)
		return (
			<div className="pager more-rows">
				<BatchMenu rows={rows} end={end} limit={limit} jumpTo={jumpTo} />
				{end < total ? (
					<button className="more-button" onClick={more}>
						Показать ещё {Math.min(limit, total - end)}
						<ChevronDown size={16} />
					</button>
				) : (
					<button className="more-button" onClick={top}>
						К началу журнала
						<ArrowUp size={16} />
					</button>
				)}
				{end < total && (
					<button className="to-start" aria-label="К началу журнала" onClick={top}>
						<ArrowUp size={17} />
					</button>
				)}
			</div>
		);
	const jump = count > 7;
	const start = Math.min(Math.max(0, page - 2), Math.max(0, count - 5));
	const pages = Array.from({ length: jump ? 5 : count }, (_, i) => i + (jump ? start : 0));
	return (
		<div className="pager" role="group" aria-label="Страницы журнала">
			<span>
				{page * limit + 1}–{end} из {total}
			</span>
			<button aria-label="Предыдущая страница" onClick={() => go(page - 1)} disabled={!page}>
				<ChevronLeft size={18} />
			</button>
			{pages.map((i) => (
				<button
					key={i}
					aria-label={"Страница " + (i + 1)}
					aria-current={page === i ? "page" : undefined}
					onClick={() => go(i)}
				>
					{i + 1}
				</button>
			))}
			<button aria-label="Следующая страница" onClick={() => go(page + 1)} disabled={page === count - 1}>
				<ChevronRight size={18} />
			</button>
			{jump && (
				<label className="page-jump" title="Перейти к странице">
					…
					<select value={page} aria-label="Перейти к странице" onChange={(e) => go(+e.target.value)}>
						{Array.from({ length: count }, (_, i) => (
							<option key={i} value={i}>
								Страница {i + 1}
							</option>
						))}
					</select>
				</label>
			)}
		</div>
	);
}
export function Back({ onClick, disabled }: { onClick: (() => void) | undefined; disabled: boolean }) {
	return (
		<button
			className="icon small-back"
			type="button"
			aria-label="Назад"
			title="Назад"
			disabled={disabled}
			onClick={onClick}
		>
			<ArrowLeft size={20} />
		</button>
	);
}
export const norm = (s: string) => s.toLocaleLowerCase("ru").trim().replace(/\s+/g, " ");
export function useNarrow(max: number) {
	const media = useMemo(
		() => typeof window === "undefined" ? undefined : window.matchMedia?.(`(max-width: ${max}px)`),
		[max],
	);
	const subscribe = useCallback((notify: () => void) => {
		media?.addEventListener("change", notify);
		return () => media?.removeEventListener("change", notify);
	}, [media]);
	return useSyncExternalStore(subscribe, () => media?.matches ?? false, () => false);
}
