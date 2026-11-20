"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as Popover from "@radix-ui/react-popover";
import {
	BadgeDollarSign,
	CalendarDays,
	Check,
	ChevronDown,
	HandCoins,
	PackagePlus,
	Pencil,
	Plus,
	ReceiptText,
	RotateCcw,
	ShoppingCart,
	Trash2,
} from "lucide-react";
import { type FormEvent, type ReactNode, useDeferredValue, useId, useRef, useState } from "react";
import type {
	DirectAccountingEntry,
	DirectAccountingEntriesQuery,
	DirectAccountingExpenseInput,
	DirectAccountingReceiptInput,
	DirectAccountingSaleInput,
	DirectAccountingSalaryInput,
	DirectAccountingTransferInput,
} from "@buhta/shared";
import {
	createDirectAccountingExpense,
	createDirectAccountingReceipt,
	createDirectAccountingSale,
	createDirectAccountingSalary,
	createDirectAccountingTransfer,
	deleteDirectAccountingExpense,
	deleteDirectAccountingReceipt,
	deleteDirectAccountingSale,
	deleteDirectAccountingSalary,
	getDirectAccountingStatistics,
	deleteDirectAccountingTransfer,
	listDirectAccountingEntries,
	listDirectAccountingSuggestions,
	updateDirectAccountingExpense,
	updateDirectAccountingReceipt,
	updateDirectAccountingSale,
	updateDirectAccountingSalary,
	updateDirectAccountingTransfer,
} from "../../lib/api-client";
import { DIRECT_ACCOUNTING_SALARY_VISIBLE } from "../../lib/direct-accounting-visibility";
import { formatGroupedRubles } from "../../lib/money-format";
import { DateRangePickerPanel } from "../../ui/DateRangePickerPanel";
import { SegmentedControl } from "../../ui/SegmentedControl";
import {
	parseExpenseDraft,
	parseReceiptDraft,
	parseSaleDraft,
	parseSalaryDraft,
	parseTransferDraft,
	type DirectAccountingDraft,
	type DraftFieldError,
} from "./direct-accounting-input";

const QUANTITY_FORMATTER = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
	day: "numeric",
	month: "short",
	timeZone: "Asia/Vladivostok",
});
const BUSINESS_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
	day: "2-digit",
	month: "2-digit",
	timeZone: "Asia/Vladivostok",
	year: "numeric",
});
const DAY_MS = 24 * 60 * 60 * 1_000;
const MAX_LIST_RANGE_DAYS = 366;
type ListPeriod = "day" | "month" | "all";

const LIST_PERIOD_OPTIONS: Array<{ value: ListPeriod; label: string }> = [
	{ value: "day", label: "Сегодня" },
	{ value: "month", label: "30 дней" },
	{ value: "all", label: "Всего" },
];

type EntriesListSelection =
	| { mode: "preset"; period: ListPeriod }
	| { mode: "custom"; dateFrom: string; dateTo: string };

type EntryKind = DirectAccountingEntry["kind"];

type SaveInput = (
	| { kind: "sale"; input: DirectAccountingSaleInput }
	| { kind: "receipt"; input: DirectAccountingReceiptInput }
	| { kind: "expense"; input: DirectAccountingExpenseInput }
	| { kind: "transfer"; input: DirectAccountingTransferInput }
	| { kind: "salary"; input: DirectAccountingSalaryInput }
) & { entryId: string | undefined };

export function DirectAccountingHome({ accountAction, online }: { accountAction?: ReactNode; online: boolean }) {
	const queryClient = useQueryClient();
	const formRef = useRef<HTMLFormElement>(null);
	const productNameRef = useRef<HTMLInputElement>(null);
	const entryToReveal = useRef<string | null>(null);
	const formId = useId();
	const today = businessDateKey();
	const [listSelection, setListSelection] = useState<EntriesListSelection>({ mode: "preset", period: "month" });
	const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
	const [customDateFrom, setCustomDateFrom] = useState(today);
	const [customDateTo, setCustomDateTo] = useState(today);
	const [customPeriodError, setCustomPeriodError] = useState<string | null>(null);
	const [entryKind, setEntryKind] = useState<EntryKind>("sale");
	const [editing, setEditing] = useState<{ entry: DirectAccountingEntry; draft: DirectAccountingDraft } | null>(null);
	const [drafts, setDrafts] = useState<Partial<Record<EntryKind, DirectAccountingDraft>>>({});
	const [formError, setFormError] = useState<DraftFieldError | null>(null);
	const [success, setSuccess] = useState<{ message: string; saved?: { id: string; occurredOn: string } } | null>(null);
	const editingEntry = editing?.entry;
	const draft = editing?.draft ?? drafts[entryKind] ?? emptyDraft(today);
	const deferredProductName = useDeferredValue(draft.productName.trim());
	const listRange = listSelection.mode === "custom"
		? { dateFrom: listSelection.dateFrom, dateTo: listSelection.dateTo }
		: listSelection.period === "all" ? null : trailingDateRange(today, listSelection.period);
	const listQuery: DirectAccountingEntriesQuery = listRange ?? { all: true };
	const {
		data: entriesData,
		error: entriesError,
		isLoading: entriesLoading,
	} = useQuery({
		queryKey: ["direct-accounting", "entries", listQuery],
		queryFn: () => listDirectAccountingEntries(listQuery),
	});
	const { data: suggestionsData } = useQuery({
		queryKey: ["direct-accounting", "suggestions", entryKind, deferredProductName],
		queryFn: () => listDirectAccountingSuggestions(deferredProductName, entryKind === "expense" ? "expense" : "stock"),
		enabled: entryKind === "sale" || entryKind === "receipt" || entryKind === "expense",
	});
	const parsedSalaryPreview = entryKind === "salary"
		? parseSalaryDraft({ ...draft, productName: draft.productName || "Предпросмотр" }, today)
		: null;
	const salaryPreviewInput = parsedSalaryPreview && !("field" in parsedSalaryPreview) ? parsedSalaryPreview : null;
	const { data: salaryPreviewData } = useQuery({
		queryKey: ["direct-accounting", "salary-preview", salaryPreviewInput],
		queryFn: () => getDirectAccountingStatistics({
			dateFrom: salaryPreviewInput?.periodFrom ?? today,
			dateTo: salaryPreviewInput?.periodTo ?? today,
		}),
		enabled: Boolean(salaryPreviewInput),
	});
	const saveMutation = useMutation({
		mutationFn: async (save: SaveInput) => {
			if (save.kind === "salary") {
				const { salary } = await (save.entryId
					? updateDirectAccountingSalary(save.entryId, save.input)
					: createDirectAccountingSalary(save.input));
				return { id: salary.id, occurredOn: salary.periodTo };
			}
			if (save.kind === "transfer") {
				const { transfer } = await (save.entryId
					? updateDirectAccountingTransfer(save.entryId, save.input)
					: createDirectAccountingTransfer(save.input));
				return { id: transfer.id, occurredOn: transfer.transferredOn };
			}
			if (save.kind === "expense") {
				const { expense } = await (save.entryId
					? updateDirectAccountingExpense(save.entryId, save.input)
					: createDirectAccountingExpense(save.input));
				return { id: expense.id, occurredOn: expense.spentOn };
			}
			if (save.kind === "receipt") {
				const { receipt } = await (save.entryId
					? updateDirectAccountingReceipt(save.entryId, save.input)
					: createDirectAccountingReceipt(save.input));
				return { id: receipt.id, occurredOn: receipt.receivedOn };
			}
			const { sale } = await (save.entryId
				? updateDirectAccountingSale(save.entryId, save.input)
				: createDirectAccountingSale(save.input));
			return { id: sale.id, occurredOn: sale.soldOn };
		},
		onSuccess: async (response, variables) => {
			if (!variables.entryId) {
				setDrafts((current) => {
					const remaining = { ...current };
					delete remaining[variables.kind];
					return remaining;
				});
			}
			setEditing(null);
			setFormError(null);
			setSuccess({
				saved: response,
				message: variables.entryId
					? "Запись обновлена"
					: variables.kind === "sale"
						? "Продажа добавлена"
						: variables.kind === "receipt" ? "Приход добавлен" : variables.kind === "expense" ? "Затрата добавлена" : variables.kind === "salary" ? "Зарплата рассчитана" : "Передача добавлена",
			});
			await invalidateDirectAccounting(queryClient);
		},
	});
	const deleteMutation = useMutation({
		mutationFn: (entry: DirectAccountingEntry) => entry.kind === "sale"
			? deleteDirectAccountingSale(entry.id)
			: entry.kind === "receipt"
				? deleteDirectAccountingReceipt(entry.id)
				: entry.kind === "expense" ? deleteDirectAccountingExpense(entry.id) : entry.kind === "salary" ? deleteDirectAccountingSalary(entry.id) : deleteDirectAccountingTransfer(entry.id),
		onSuccess: async () => {
			setEditing(null);
			setFormError(null);
			setSuccess({ message: "Запись удалена" });
			await invalidateDirectAccounting(queryClient);
		},
	});

	function updateDraft(values: Partial<DirectAccountingDraft>) {
		if (editing) {
			setEditing((current) => current && { ...current, draft: { ...current.draft, ...values } });
		} else {
			setDrafts((current) => ({
				...current,
				[entryKind]: { ...(current[entryKind] ?? emptyDraft(today)), ...values },
			}));
		}
		setFormError((current) => current && current.field in values ? null : current);
		setSuccess(null);
	}

	function beginEdit(entry: DirectAccountingEntry) {
		setEntryKind(entry.kind);
		setEditing({
			entry,
			draft: {
				productName: entryName(entry),
				occurredOn: entry.occurredOn,
				quantityKg: entry.kind === "sale" || entry.kind === "receipt" ? String(entry.quantityKg).replace(".", ",") : "",
				unitPriceRubles: entry.kind === "sale" ? centsToInput(entry.unitPriceCents) : "",
				amountRubles: entry.kind === "expense" || entry.kind === "transfer" ? centsToInput(entry.amountCents) : "",
				periodFrom: entry.kind === "salary" ? entry.periodFrom : entry.occurredOn,
				periodTo: entry.kind === "salary" ? entry.periodTo : entry.occurredOn,
				ratePercent: entry.kind === "salary" ? formatRatePercent(entry.rateBasisPoints) : "",
			},
		});
		setFormError(null);
		setSuccess(null);
		requestAnimationFrame(() => {
			formRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
			productNameRef.current?.focus({ preventScroll: true });
		});
	}

	function cancelEdit() {
		setEditing(null);
		setFormError(null);
	}

	function reportDraftError(error: DraftFieldError) {
		setFormError(error);
		const field = formRef.current?.elements.namedItem(error.field);
		if (field instanceof HTMLInputElement) field.focus();
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!online || pending) return;
		const entryId = editingEntry?.id;
		if (entryKind === "salary") {
			const parsed = parseSalaryDraft(draft, today);
			if ("field" in parsed) return reportDraftError(parsed);
			saveMutation.mutate({ kind: entryKind, input: parsed, entryId });
			return;
		}
		if (entryKind === "sale") {
			const parsed = parseSaleDraft(draft, today);
			if ("field" in parsed) return reportDraftError(parsed);
			saveMutation.mutate({ kind: entryKind, input: parsed, entryId });
			return;
		}
		if (entryKind === "expense") {
			const parsed = parseExpenseDraft(draft, today);
			if ("field" in parsed) return reportDraftError(parsed);
			saveMutation.mutate({ kind: entryKind, input: parsed, entryId });
			return;
		}
		if (entryKind === "transfer") {
			const parsed = parseTransferDraft(draft, today);
			if ("field" in parsed) return reportDraftError(parsed);
			saveMutation.mutate({ kind: entryKind, input: parsed, entryId });
			return;
		}
		const parsed = parseReceiptDraft(draft, today);
		if ("field" in parsed) return reportDraftError(parsed);
		saveMutation.mutate({ kind: entryKind, input: parsed, entryId });
	}

	function removeEditingEntry() {
		if (!editingEntry || !window.confirm(`Удалить ${entryKindAccusative(editingEntry.kind)} «${entryName(editingEntry)}»?`)) {
			return;
		}
		deleteMutation.mutate(editingEntry);
	}

	function selectListPreset(period: ListPeriod) {
		entryToReveal.current = null;
		setListSelection({ mode: "preset", period });
		setPeriodPickerOpen(false);
		setCustomPeriodError(null);
	}

	function changePeriodPickerOpen(open: boolean) {
		if (open) {
			const initialRange = listRange ?? trailingDateRange(today, "month");
			setCustomDateFrom(initialRange.dateFrom);
			setCustomDateTo(initialRange.dateTo);
			setCustomPeriodError(null);
		}
		setPeriodPickerOpen(open);
	}

	function applyListRange() {
		const effectiveDateTo = customDateTo || customDateFrom;
		const validationError = validateListRange(customDateFrom, effectiveDateTo, today);
		if (validationError) {
			setCustomPeriodError(validationError);
			return;
		}
		entryToReveal.current = null;
		setListSelection({ mode: "custom", dateFrom: customDateFrom, dateTo: effectiveDateTo });
		setCustomDateTo(effectiveDateTo);
		setCustomPeriodError(null);
		setPeriodPickerOpen(false);
	}

	const parsedSaleDraft = parseSaleDraft(draft, today);
	const draftTotal = entryKind === "sale" && !("field" in parsedSaleDraft)
		? Math.round(parsedSaleDraft.quantityKg * parsedSaleDraft.unitPriceCents)
		: null;
	const salaryPreview = salaryPreviewInput && salaryPreviewData
		? {
			baseRevenueCents: salaryPreviewData.selection.revenueCents,
			amountCents: Math.round(salaryPreviewData.selection.revenueCents * salaryPreviewInput.rateBasisPoints / 10_000),
		}
		: null;
	const visibleEntries = entriesData?.entries.filter((entry) => entry.kind === entryKind) ?? [];
	const ledgerTotal = visibleEntries.reduce((total, entry) => {
		if (entry.kind === "sale") return total + entry.totalCents;
		if (entry.kind === "receipt") return total + entry.quantityKg;
		return total + entry.amountCents;
	}, 0);
	const pending = saveMutation.isPending || deleteMutation.isPending;
	const mutationError = saveMutation.error ?? deleteMutation.error;

	const saved = success?.saved;
	const savedOutsidePeriod = saved && listRange
		&& (saved.occurredOn < listRange.dateFrom || saved.occurredOn > listRange.dateTo);
	const nameLabel = entryKind === "transfer" ? "Кому / комментарий" : entryKind === "salary" ? "Имя и фамилия" : "Наименование";

	function showSavedEntry() {
		if (!saved) return;
		const date = saved.occurredOn;
		if (date === today) {
			selectListPreset("day");
		} else {
			setListSelection({ mode: "custom", dateFrom: date, dateTo: date });
		}
		entryToReveal.current = saved.id;
	}

	function focusSavedEntry(row: HTMLButtonElement | null) {
		if (!row || !saved || entryToReveal.current !== saved.id) return;
		entryToReveal.current = null;
		row.scrollIntoView?.({ block: "nearest" });
		row.focus({ preventScroll: true });
	}

	function fieldError(field: keyof DirectAccountingDraft) {
		return formError?.field === field ? {
			"aria-invalid": true,
			"aria-describedby": `${formId}-${field}-error`,
		} : {};
	}

	function fieldErrorMessage(field: keyof DirectAccountingDraft) {
		return formError?.field === field ? (
			<span className="direct-accounting-field-error" id={`${formId}-${field}-error`} role="alert">{formError.message}</span>
		) : null;
	}

	return (
		<section className="screen-stack direct-accounting-home">
			<header className="direct-accounting-header">
				<h1>Учёт</h1>
				{accountAction}
			</header>

			<SegmentedControl
				ariaLabel="Вид операции"
				className="direct-accounting-entry-type"
				iconSize={17}
				items={[
					{ value: "sale", label: "Продажа", icon: ShoppingCart, disabled: pending || Boolean(editingEntry) },
					{ value: "receipt", label: "Приход", icon: PackagePlus, disabled: pending || Boolean(editingEntry) },
					{ value: "expense", label: "Затраты", icon: ReceiptText, disabled: pending || Boolean(editingEntry) },
					{ value: "transfer", label: "Передача", icon: HandCoins, disabled: pending || Boolean(editingEntry) },
					{ value: "salary", label: "Зарплата", icon: BadgeDollarSign, disabled: pending || Boolean(editingEntry) },
				].filter(({ value }) => DIRECT_ACCOUNTING_SALARY_VISIBLE || value !== "salary")}
				onChange={(kind) => {
					if (kind === entryKind) return;
					setEntryKind(kind as EntryKind);
					setFormError(null);
					setSuccess(null);
					entryToReveal.current = null;
				}}
				role="group"
				value={entryKind}
			/>

			<div className="direct-accounting-workspace">
				<form className="direct-accounting-form" onSubmit={submit} ref={formRef}>
					<div className="direct-accounting-form-heading">
						<div className="direct-accounting-form-title">
							<h2>{formatEntryFormTitle(entryKind, Boolean(editingEntry))}</h2>
						</div>
						{editingEntry ? (
							<button className="direct-accounting-reset" disabled={pending} onClick={cancelEdit} type="button">
								<RotateCcw aria-hidden size={15} />
								Отмена
							</button>
						) : null}
					</div>

					<label className="field direct-accounting-name-field">
					<span>{nameLabel}</span>
					<input
						aria-label={nameLabel}
						autoComplete="off"
						disabled={pending}
						{...fieldError("productName")}
						list={entryKind === "sale" || entryKind === "receipt" || entryKind === "expense" ? "direct-accounting-products" : undefined}
						maxLength={entryKind === "transfer" ? 240 : 120}
						name="productName"
						onChange={(event) => updateDraft({ productName: event.target.value })}
						placeholder={entryKind === "transfer" ? "Например, Ивану на закупку" : entryKind === "salary" ? "Например, Иван Петров" : entryKind === "expense" ? "Например, доставка" : "Например, икра кеты"}
						ref={productNameRef}
						value={draft.productName}
					/>
					<datalist id="direct-accounting-products">
						{suggestionsData?.suggestions.map((name) => <option aria-label={name} key={name} value={name} />)}
					</datalist>
					{fieldErrorMessage("productName")}
					</label>

					{entryKind === "salary" ? (
						<div className="direct-accounting-salary-fields">
							<SalaryDateField
								disabled={pending}
								errorMessage={fieldErrorMessage("periodFrom")}
								inputProps={fieldError("periodFrom")}
								label="Начало"
								max={draft.periodTo || today}
								name="periodFrom"
								onChange={(periodFrom) => updateDraft({ periodFrom })}
								value={draft.periodFrom}
							/>
							<SalaryDateField
								disabled={pending}
								errorMessage={fieldErrorMessage("periodTo")}
								inputProps={fieldError("periodTo")}
								label="Окончание"
								max={today}
								min={draft.periodFrom}
								name="periodTo"
								onChange={(periodTo) => updateDraft({ periodTo })}
								value={draft.periodTo}
							/>
							<label className="field direct-accounting-rate-field">
								<span>Процент</span>
								<span className="direct-accounting-rate-control">
									<input aria-label="Процент" disabled={pending} {...fieldError("ratePercent")} name="ratePercent" inputMode="decimal" onChange={(event) => updateDraft({ ratePercent: event.target.value })} placeholder="0,00" value={draft.ratePercent} />
									<span>%</span>
								</span>
								{fieldErrorMessage("ratePercent")}
							</label>
						</div>
					) : <div className={entryKind === "sale" ? "direct-accounting-fields" : "direct-accounting-fields compact"}>
					<label className="field">
						<span>Дата</span>
						<span className="direct-accounting-date-control">
							<span>{formatNumericDate(draft.occurredOn)}</span>
							<CalendarDays aria-hidden size={14} />
							<input
								aria-label="Дата"
								disabled={pending}
								{...fieldError("occurredOn")}
								max={today}
								name="occurredOn"
								onChange={(event) => updateDraft({ occurredOn: event.target.value })}
								required
								type="date"
								value={draft.occurredOn}
							/>
						</span>
						{fieldErrorMessage("occurredOn")}
					</label>
					{entryKind === "sale" || entryKind === "receipt" ? <label className="field">
						<span>Количество, кг</span>
						<input
							aria-label="Количество, кг"
							disabled={pending}
							{...fieldError("quantityKg")}
							inputMode="decimal"
							name="quantityKg"
							onChange={(event) => updateDraft({ quantityKg: event.target.value })}
							placeholder="0,000"
							value={draft.quantityKg}
						/>
						{fieldErrorMessage("quantityKg")}
					</label> : null}
					{entryKind === "sale" ? <label className="field">
						<span>Цена за кг, ₽</span>
						<input
							aria-label="Цена за кг, ₽"
							disabled={pending}
							{...fieldError("unitPriceRubles")}
							inputMode="decimal"
							name="unitPriceRubles"
							onChange={(event) => updateDraft({ unitPriceRubles: event.target.value })}
							placeholder="0,00"
							value={draft.unitPriceRubles}
						/>
						{fieldErrorMessage("unitPriceRubles")}
					</label> : entryKind === "expense" || entryKind === "transfer" ? <label className="field">
						<span>Сумма, ₽</span>
						<input
							aria-label="Сумма, ₽"
							disabled={pending}
							{...fieldError("amountRubles")}
							inputMode="decimal"
							name="amountRubles"
							onChange={(event) => updateDraft({ amountRubles: event.target.value })}
							placeholder="0,00"
							value={draft.amountRubles}
						/>
						{fieldErrorMessage("amountRubles")}
					</label> : null}
					</div>}

					{draftTotal !== null ? (
						<div className="direct-accounting-total">
							<span>Итого</span>
							<strong>{formatGroupedRubles(draftTotal)}</strong>
						</div>
					) : null}
					{entryKind === "salary" && salaryPreview ? (
						<div className="direct-accounting-salary-preview">
							<span>Выручка за период <strong>{formatGroupedRubles(salaryPreview.baseRevenueCents)}</strong></span>
							<span>Зарплата <strong>{formatGroupedRubles(salaryPreview.amountCents)}</strong></span>
						</div>
					) : null}
					{entryKind === "salary" && salaryPreviewData?.selection.revenueCents === 0 ? (
						<p className="muted direct-accounting-salary-empty">За выбранный период продаж нет — зарплату рассчитать нельзя.</p>
					) : null}

					{mutationError ? <p className="form-error">{mutationError.message}</p> : null}
					{success ? (
						<div className="direct-accounting-success">
							<Check aria-hidden size={15} />
							<output>{success.message}</output>
							{savedOutsidePeriod ? (
								<button className="direct-accounting-show-saved" disabled={pending} onClick={showSavedEntry} type="button">Показать запись</button>
							) : null}
						</div>
					) : null}

					<div className="direct-accounting-form-actions">
					{editingEntry ? (
						<button
							aria-label={`Удалить ${entryKindAccusative(entryKind)}`}
							className="direct-accounting-delete"
							disabled={!online || pending}
							onClick={removeEditingEntry}
							type="button"
						>
							<Trash2 aria-hidden size={17} />
							Удалить
						</button>
					) : null}
					<button className="primary-button direct-accounting-submit" disabled={!online || pending || (entryKind === "salary" && salaryPreviewData?.selection.revenueCents === 0)} type="submit">
						{editingEntry ? <Pencil aria-hidden size={16} /> : <Plus aria-hidden size={17} />}
						{pending ? "Сохраняем…" : editingEntry ? "Сохранить изменения" : formatCreateLabel(entryKind)}
					</button>
					</div>
				</form>

				<section className="direct-accounting-ledger" aria-label={`${entryKindSubject(entryKind)} за выбранный период`}>
					<div className="direct-accounting-ledger-toolbar">
						<div className="direct-accounting-ledger-heading">
							<h2>{entryKindSubject(entryKind)}</h2>
						</div>
						<div className="direct-accounting-list-controls">
					<SegmentedControl
						ariaLabel="Период списка операций"
						className="direct-accounting-list-period-control"
						items={LIST_PERIOD_OPTIONS}
						onChange={selectListPreset}
						role="group"
						value={listSelection.mode === "preset" ? listSelection.period : null}
					/>
					<Popover.Root open={periodPickerOpen} onOpenChange={changePeriodPickerOpen}>
						<Popover.Trigger asChild>
							<button
								aria-controls="direct-accounting-list-period-picker"
								aria-expanded={periodPickerOpen}
								className={listSelection.mode === "custom" ? "direct-accounting-range-button active" : "direct-accounting-range-button"}
								type="button"
							>
								<CalendarDays aria-hidden size={17} />
								<span>{listRange ? formatDateRange(listRange.dateFrom, listRange.dateTo) : "Все даты"}</span>
								<ChevronDown aria-hidden size={15} />
							</button>
						</Popover.Trigger>
						<Popover.Portal>
							<Popover.Content
								align="end"
								aria-label="Выбор периода списка операций"
								className="director-dashboard-period-picker direct-accounting-period-picker"
								collisionPadding={12}
								id="direct-accounting-list-period-picker"
								sideOffset={8}
							>
								<p className="direct-accounting-period-hint">Выберите один день или диапазон</p>
								<DateRangePickerPanel
									ariaLabel="Календарь списка операций"
									dateFrom={customDateFrom}
									dateTo={customDateTo}
									error={customPeriodError}
									maxDate={today}
									maxDays={MAX_LIST_RANGE_DAYS}
									onChange={({ dateFrom, dateTo }) => {
										setCustomDateFrom(dateFrom);
										setCustomDateTo(dateTo);
										setCustomPeriodError(null);
									}}
								/>
								<div className="director-dashboard-period-actions">
									<Popover.Close asChild><button type="button">Отмена</button></Popover.Close>
									<button type="button" onClick={applyListRange}>Показать</button>
								</div>
							</Popover.Content>
						</Popover.Portal>
					</Popover.Root>
						</div>
					</div>
					{visibleEntries.length ? (
						<div className="direct-accounting-ledger-total">
							<span>Итого · <span>{formatOperationCount(visibleEntries.length)}</span></span>
							<strong>{formatLedgerTotal(entryKind, ledgerTotal)}</strong>
						</div>
					) : null}
					{entriesLoading ? <p className="muted">Загрузка записей…</p> : null}
					{entriesError ? <p className="form-error">{entriesError.message}</p> : null}
					{!entriesLoading && !entriesError && visibleEntries.length === 0 ? <p className="direct-accounting-empty">За выбранный период операций нет.</p> : null}
					{visibleEntries.length ? (
						<div className={`direct-accounting-ledger-columns-desktop ${entryKind}`} aria-hidden>
							<span>{entryKind === "salary" ? "Период" : "Дата"}</span>
							<span>{entryKind === "transfer" ? "Кому / комментарий" : entryKind === "salary" ? "Сотрудник" : "Наименование"}</span>
							{entryKind === "sale" ? <span>Количество</span> : null}
							{entryKind === "sale" ? <span>Цена за кг</span> : null}
							{entryKind === "salary" ? <span>Процент</span> : null}
							{entryKind === "salary" ? <span>Выручка</span> : null}
							<span>{entryKind === "receipt" ? "Количество" : "Сумма"}</span>
							<span aria-hidden />
						</div>
					) : null}
					<div className="direct-accounting-rows">
						{visibleEntries.map((entry) => (
							<button className={`direct-accounting-row ${entry.kind}`}
								disabled={pending}
								key={`${entry.kind}-${entry.id}`}
								onClick={() => beginEdit(entry)}
								ref={saved?.id === entry.id ? focusSavedEntry : undefined}
								type="button">
								<time className="direct-accounting-row-date" dateTime={entry.occurredOn}>{entry.kind === "salary" ? formatDateRange(entry.periodFrom, entry.periodTo) : formatNumericDate(entry.occurredOn)}</time>
								<span className="direct-accounting-row-main">
									<strong>{entryName(entry)}</strong>
									<small>{formatEntryMeta(entry)}</small>
								</span>
								{entry.kind === "sale" ? <span className="direct-accounting-row-quantity">{formatQuantity(entry.quantityKg)} кг</span> : null}
								{entry.kind === "sale" ? <span className="direct-accounting-row-price">{formatGroupedRubles(entry.unitPriceCents)}</span> : null}
								{entry.kind === "salary" ? <span className="direct-accounting-row-quantity">{formatRatePercent(entry.rateBasisPoints)}%</span> : null}
								{entry.kind === "salary" ? <span className="direct-accounting-row-price">{formatGroupedRubles(entry.baseRevenueCents)}</span> : null}
								<strong className="direct-accounting-row-value">{entry.kind === "sale" ? formatGroupedRubles(entry.totalCents) : entry.kind === "receipt" ? `+${formatQuantity(entry.quantityKg)} кг` : formatGroupedRubles(entry.amountCents)}</strong>
								<Pencil aria-hidden className="direct-accounting-row-edit" size={15} />
							</button>
						))}
					</div>
				</section>
			</div>
		</section>
	);
}

function centsToInput(cents: number): string {
	const rubles = Math.floor(cents / 100);
	const kopecks = cents % 100;
	return kopecks ? `${rubles},${String(kopecks).padStart(2, "0")}` : String(rubles);
}

function emptyDraft(occurredOn: string): DirectAccountingDraft {
	return { productName: "", occurredOn, quantityKg: "", unitPriceRubles: "", amountRubles: "", periodFrom: occurredOn, periodTo: occurredOn, ratePercent: "" };
}

function SalaryDateField({ disabled, errorMessage, inputProps, name, label, value, min, max, onChange }: {
	disabled: boolean;
	errorMessage: ReactNode;
	inputProps: { "aria-invalid"?: boolean; "aria-describedby"?: string };
	name: "periodFrom" | "periodTo";
	label: string;
	value: string;
	min?: string;
	max: string;
	onChange: (value: string) => void;
}) {
	return (
		<label className="field">
			<span>{label}</span>
			<span className="direct-accounting-date-control">
				<span>{formatNumericDate(value)}</span>
				<CalendarDays aria-hidden size={14} />
				<input aria-label={label} disabled={disabled} {...inputProps} max={max} min={min} name={name} onChange={(event) => onChange(event.target.value)} required type="date" value={value} />
			</span>
			{errorMessage}
		</label>
	);
}

function businessDateKey(date = new Date()): string {
	const parts = Object.fromEntries(BUSINESS_DATE_FORMATTER.formatToParts(date).map((part) => [part.type, part.value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}

function formatQuantity(value: number): string {
	return QUANTITY_FORMATTER.format(value);
}

function formatOperationCount(count: number): string {
	const mod100 = count % 100;
	const mod10 = count % 10;
	const forms = ["операция", "операции", "операций"];
	const noun = mod100 >= 11 && mod100 <= 14 ? forms[2] : mod10 === 1 ? forms[0] : mod10 >= 2 && mod10 <= 4 ? forms[1] : forms[2];
	return `${count} ${noun}`;
}

function formatEntryFormTitle(kind: EntryKind, editing: boolean): string {
	if (kind === "sale") return editing ? "Исправление продажи" : "Новая продажа";
	if (kind === "receipt") return editing ? "Исправление прихода" : "Новый приход";
	if (kind === "expense") return editing ? "Исправление затраты" : "Новая затрата";
	if (kind === "salary") return editing ? "Перерасчет зарплаты" : "Новая зарплата";
	return editing ? "Исправление передачи средств" : "Новая передача средств";
}

function trailingDateRange(anchorDate: string, period: Exclude<ListPeriod, "all">) {
	const days = period === "day" ? 1 : 30;
	const anchor = new Date(`${anchorDate}T00:00:00.000Z`);
	const from = new Date(anchor.getTime() - (days - 1) * DAY_MS);
	return { dateFrom: from.toISOString().slice(0, 10), dateTo: anchorDate };
}

function validateListRange(dateFrom: string, dateTo: string, today: string): string | null {
	if (!dateFrom || !dateTo) return "Выберите дату или диапазон.";
	if (dateFrom > dateTo) return "Дата окончания должна быть не раньше даты начала.";
	if (dateTo > today) return "Будущую дату выбрать нельзя.";
	const from = new Date(`${dateFrom}T00:00:00.000Z`);
	const to = new Date(`${dateTo}T00:00:00.000Z`);
	if (Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1 > MAX_LIST_RANGE_DAYS) {
		return "Период не должен быть больше 366 дней.";
	}
	return null;
}

function formatNumericDate(value: string): string {
	const [year, month, day] = value.split("-");
	return year && month && day ? `${day}.${month}.${year}` : "Выберите дату";
}

function formatDateRange(dateFrom: string, dateTo: string): string {
	if (dateFrom === dateTo) return formatDate(dateFrom);
	return `${formatDate(dateFrom)} - ${formatDate(dateTo)}`;
}

function formatDate(value: string): string {
	return SHORT_DATE_FORMATTER.format(new Date(`${value}T00:00:00.000Z`));
}

async function invalidateDirectAccounting(queryClient: QueryClient) {
	await queryClient.invalidateQueries({ queryKey: ["direct-accounting"] });
}

function entryName(entry: DirectAccountingEntry): string {
	return entry.kind === "expense" ? entry.name : entry.kind === "transfer" ? entry.comment : entry.kind === "salary" ? entry.employeeName : entry.productName;
}

function formatEntryMeta(entry: DirectAccountingEntry): string {
	if (entry.kind === "expense" || entry.kind === "transfer" || entry.kind === "receipt") return formatDate(entry.occurredOn);
	if (entry.kind === "salary") return `${formatDateRange(entry.periodFrom, entry.periodTo)} · ${formatRatePercent(entry.rateBasisPoints)}% от ${formatGroupedRubles(entry.baseRevenueCents)}`;
	return `${formatDate(entry.occurredOn)} · ${formatQuantity(entry.quantityKg)} кг × ${formatGroupedRubles(entry.unitPriceCents)}/кг`;
}

function entryKindSubject(kind: EntryKind): string {
	return kind === "sale" ? "Продажи" : kind === "receipt" ? "Приходы" : kind === "expense" ? "Затраты" : kind === "salary" ? "Зарплаты" : "Передачи";
}

function entryKindAccusative(kind: EntryKind): string {
	return kind === "sale" ? "продажу" : kind === "receipt" ? "приход" : kind === "expense" ? "затрату" : kind === "salary" ? "зарплату" : "передачу";
}

function formatCreateLabel(kind: EntryKind): string {
	return kind === "sale" ? "Добавить продажу" : kind === "receipt" ? "Добавить приход" : kind === "expense" ? "Добавить затрату" : kind === "salary" ? "Рассчитать зарплату" : "Добавить передачу";
}

function formatRatePercent(rateBasisPoints: number): string {
	return String(rateBasisPoints / 100).replace(".", ",");
}

function formatLedgerTotal(kind: EntryKind, total: number): string {
	return kind === "receipt" ? `${formatQuantity(total)} кг` : formatGroupedRubles(total);
}
