import {
	type KeyboardEvent,
	type FormEvent,
	type ReactNode,
	useDeferredValue,
	useState,
	useRef,
	useId,
	useEffect,
	useLayoutEffect,
} from "react";
import { CalendarDays, Check, Plus, Undo2, X, ChevronDown, Pencil, Trash2, Copy } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { parseSaleDraft, parseReceiptDraft, parseExpenseDraft, parseTransferDraft } from "../direct-accounting-input";
import { useQuery } from "@tanstack/react-query";
import { listDirectAccountingSuggestions } from "../../../lib/api-client";
import type { DraftFieldError } from "../direct-accounting-input";
import {
	nameOf,
	total,
	dayKey,
	messageOf,
	type Kind,
	type Input,
	type Entry,
	type Draft,
	type Feedback,
	type Change,
	type OpenEntry,
	type Undo,
} from "./model";
import { useAccounting } from "./accounting";
import { kinds, label, money, kg, value, numeric, date, Back, norm } from "./ui";
const parse = {
	sale: parseSaleDraft,
	receipt: parseReceiptDraft,
	expense: parseExpenseDraft,
	transfer: parseTransferDraft,
};
const rubles = (c: number) => String(c / 100).replace(".", ",");
export const blank = (today = dayKey()): Draft => ({
	productName: "",
	quantityKg: "",
	occurredOn: today,
	unitPriceRubles: "",
	amountRubles: "",
	periodFrom: "",
	periodTo: "",
	ratePercent: "",
});
export const fromRow = (e: Entry) => ({
	...blank(),
	occurredOn: e.occurredOn,
	productName: nameOf(e),
	quantityKg: "quantityKg" in e ? String(e.quantityKg).replace(".", ",") : "",
	unitPriceRubles: "unitPriceCents" in e ? rubles(e.unitPriceCents) : "",
	amountRubles: "amountCents" in e ? rubles(e.amountCents) : "",
});
export const dirty = (d: Draft) => Object.entries(blank()).some(([k, v]) => d[k as keyof Draft] !== v);

type Field = keyof Draft;
type Attributes = { disabled: boolean; "aria-invalid": boolean | undefined; "aria-describedby": string | undefined };
function Suggest({
	kind,
	draft,
	update,
	attrs,
}: {
	kind: Kind;
	draft: Draft;
	update: (k: Field, v: string) => void;
	attrs: (k: Field) => Attributes;
}) {
	const { userId } = useAccounting();
	const [open, setOpen] = useState(false),
		[idx, highlight] = useState(-1);
	const id = useId(),
		ref = useRef<HTMLInputElement>(null);
	const input = draft.productName;
	const [focused, setFocused] = useState(false);
	const wrapped = input.length > 26 && !focused;
	const group = kind === "expense" ? "expense" : "stock";
	const search = useDeferredValue(input.trim());
	const { data: suggestions } = useQuery({
		queryKey: ["direct-accounting", userId, "suggestions", group, search],
		queryFn: () => listDirectAccountingSuggestions(search, group),
		enabled: open && kind !== "transfer" && search.length <= 120,
		staleTime: 30000,
	});
	const choices =
		kind === "transfer" || search !== input.trim()
			? []
			: (suggestions?.suggestions ?? []).filter((n) => norm(n) !== norm(input)).slice(0, 4);
	const invalid = attrs("productName")["aria-invalid"];
	useLayoutEffect(() => {
		if (invalid) {
			setOpen(false);
			highlight(-1);
		}
	}, [invalid]);
	const visible = open && choices.length > 0;
	function choose(name: string) {
		update("productName", name);
		setOpen(false);
		highlight(-1);
		ref.current?.form?.querySelector<HTMLInputElement>("[name=quantityKg],[name=amountRubles]")?.focus();
	}
	function onKey(e: KeyboardEvent<HTMLInputElement>) {
		if (e.nativeEvent.isComposing) return;
		if (e.key === "Escape" && visible) {
			e.preventDefault();
			e.stopPropagation();
			setOpen(false);
			highlight(-1);
		}
		if (choices.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
			e.preventDefault();
			setOpen(true);
			highlight((idx + (e.key === "ArrowDown" ? 1 : idx === -1 ? 0 : -1) + choices.length) % choices.length);
		}
		if (e.key === "Enter" && visible && choices[idx]) {
			e.preventDefault();
			choose(choices[idx]);
		}
	}
	const title = kind === "transfer" ? "Кому / комментарий" : kind === "expense" ? "Статья затрат" : "Товар";
	return (
		<div className="entry-field wide">
			<label htmlFor={id}>{title}</label>
			<Popover.Root open={visible} onOpenChange={setOpen}>
				<Popover.Anchor asChild>
					<div className={wrapped ? "suggest wrapped" : "suggest"}>
						<input
							id={id}
							ref={ref}
							name="productName"
							autoComplete="off"
							enterKeyHint="next"
							maxLength={kind === "transfer" ? 240 : 120}
							{...attrs("productName")}
							role={kind === "transfer" ? undefined : "combobox"}
							aria-autocomplete={kind === "transfer" ? undefined : "list"}
							aria-expanded={kind === "transfer" ? undefined : visible}
							aria-controls={visible ? id + "-options" : undefined}
							aria-activedescendant={visible && idx >= 0 ? id + "-" + idx : undefined}
							placeholder={
								kind === "transfer"
									? "Например, Ивану на закупку"
									: kind === "expense"
										? "Например, доставка"
										: "Например, икра кеты"
							}
							onFocus={() => {
								setOpen(!invalid);
								setFocused(true);
							}}
							onClick={() => setOpen(true)}
							onBlur={() => {
								setOpen(false);
								highlight(-1);
								setFocused(false);
							}}
							onKeyDown={onKey}
							onChange={(e) => {
								update("productName", e.target.value);
								setOpen(true);
								highlight(-1);
							}}
							value={input}
						/>
						{wrapped && <span aria-hidden>{input}</span>}
						{kind !== "transfer" && <ChevronDown size={17} />}
					</div>
				</Popover.Anchor>
				<Popover.Portal container={ref.current?.closest("dialog") || undefined}>
					<Popover.Content
						onOpenAutoFocus={(e) => e.preventDefault()}
						onCloseAutoFocus={(e) => e.preventDefault()}
						onInteractOutside={(e) => {
							if (ref.current === e.target) e.preventDefault();
						}}
						onEscapeKeyDown={(e) => {
							e.stopPropagation();
							setOpen(false);
						}}
						align="start"
						sideOffset={invalid ? 32 : 4}
						collisionPadding={8}
						className="choices"
						role="listbox"
						id={id + "-options"}
						aria-label="Подсказки"
					>
						{choices.map((n, i) => (
							<div
								key={n}
								role="option"
								id={id + "-" + i}
								aria-selected={i === idx}
								onPointerDown={(e) => e.preventDefault()}
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => choose(n)}
							>
								{n}
							</div>
						))}
					</Popover.Content>
				</Popover.Portal>
			</Popover.Root>
			{input.length > 26 && focused && <small className="long-name">{input}</small>}
		</div>
	);
}
function stripUnit(s: string, k: Field) {
	const end = k === "quantityKg" ? /\s*(?:кг|kg)\.?$/i : /\s*(?:₽|руб\.?)\s*(?:\/\s*кг)?$/i;
	const raw = s.trim().replace(end, "").trim();
	return k === "quantityKg" && /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(raw)
		? raw.replace(/[ \u00a0\u202f]/g, "")
		: raw;
}
export function EntryForm({
	kind,
	draft,
	setDraft,
	save,
	edit = false,
	back,
	feedback,
}: {
	kind: Kind;
	draft: Draft;
	setDraft: Change<Draft>;
	save: (input: Input) => Promise<void>;
	edit?: boolean;
	back?: () => void;
	feedback?: ReactNode;
}) {
	const { today, busy, offline } = useAccounting();
	const [error, setError] = useState<DraftFieldError | null>(null),
		[failure, setFailure] = useState("");
	const form = useRef<HTMLFormElement>(null),
		lock = useRef(false),
		id = useId();
	const parsed = parse[kind](draft, today);
	const preview = kind === "sale" ? parse.sale({ ...draft, productName: "Товар", occurredOn: today }, today) : null;
	const sum = preview && !("field" in preview) ? money(total(preview.quantityKg, preview.unitPriceCents)) : null;
	const stock = kind === "sale" || kind === "receipt";
	function update(k: Field, v: string) {
		setDraft({ ...draft, [k]: v });
		if (error?.field === k) setError(null);
		setFailure("");
	}
	function attrs(k: Field): Attributes {
		return {
			disabled: busy,
			"aria-invalid": error?.field === k || undefined,
			"aria-describedby": error?.field === k ? id + "-err" : undefined,
		};
	}
	function issue(k: Field) {
		return (
			error?.field === k && (
				<span className="issue" role="alert" id={id + "-err"}>
					{error.message}
				</span>
			)
		);
	}
	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (offline || busy || lock.current) return;
		if ("field" in parsed) {
			setError(parsed);
			form.current?.querySelector<HTMLInputElement>('[name="' + parsed.field + '"]')?.focus();
			return;
		}
		lock.current = true;
		setError(null);
		setFailure("");
		try {
			await save(parsed);
		} catch (e) {
			setFailure(messageOf(e));
		} finally {
			lock.current = false;
		}
	}
	function number(k: Field, t: string, hint: string, unit: string) {
		return (
			<div className="entry-field">
				<label htmlFor={id + k}>
					{t}
					<span className="sr-only">, {unit}</span>
				</label>
				<div className="num">
					<input
						id={id + k}
						name={k}
						inputMode="decimal"
						enterKeyHint={k === "quantityKg" && kind === "sale" ? "next" : "done"}
						autoComplete="off"
						placeholder={hint}
						value={draft[k]}
						{...attrs(k)}
						onChange={(e) => update(k, e.target.value)}
						onBlur={(e) => {
							const s = stripUnit(e.target.value, k);
							if (s !== e.target.value) update(k, s);
						}}
						onKeyDown={(e) => {
							if (e.key === "Enter" && k === "quantityKg" && kind === "sale") {
								e.preventDefault();
								form.current?.querySelector<HTMLInputElement>("[name=unitPriceRubles]")?.focus();
							}
						}}
						onPaste={(e) => {
							const text = e.clipboardData.getData("text/plain");
							if (!text) return;
							const el = e.currentTarget;
							e.preventDefault();
							update(
								k,
								el.value.slice(0, el.selectionStart ?? 0) +
									stripUnit(text, k) +
									el.value.slice(el.selectionEnd ?? el.value.length),
							);
						}}
					/>
					<span aria-hidden>{unit}</span>
				</div>
				{issue(k)}
			</div>
		);
	}
	return (
		<form className={"entry-form" + (edit ? "" : " panel")} ref={form} onSubmit={submit} noValidate>
			<div className="form-head">
				{edit ? (
					<>
						<Back disabled={busy} onClick={back} />
						<h2>Исправление</h2>
					</>
				) : (
					<h2>{kinds[kind].title}</h2>
				)}
				<label className="entry-date">
					<CalendarDays size={15} />
					<span>
						{draft.occurredOn === today
							? "Сегодня, " + date(today)
							: draft.occurredOn
								? numeric(draft.occurredOn)
								: "Дата"}
					</span>
					<input
						aria-label="Дата"
						name="occurredOn"
						type="date"
						max={today}
						value={draft.occurredOn}
						{...attrs("occurredOn")}
						onChange={(e) => update("occurredOn", e.target.value)}
					/>
				</label>
			</div>
			{issue("occurredOn")}
			<div>
				<Suggest {...{ kind, draft, update, attrs }} />
				{issue("productName")}
			</div>
			<div className={"field-pair " + kind}>
				{stock
					? number("quantityKg", "Количество", "0,000", "кг")
					: number("amountRubles", "Сумма", "0,00", "₽")}
				{kind === "sale" && number("unitPriceRubles", "Цена за кг", "0,00", "₽")}
			</div>
			{kind === "sale" && (
				<div className="live-sum">
					<span>Итого</span>
					<output aria-label="Итого">{sum ?? "—"}</output>
				</div>
			)}
			{failure && (
				<p role="alert" className="issue failure">
					{failure}
				</p>
			)}
			{offline && <p className="issue">Сохранение доступно при подключении к сети.</p>}
			<button className="solid" type="submit" disabled={busy || offline}>
				{edit ? <Check size={18} /> : <Plus size={18} />}
				{busy ? "Подождите…" : failure ? "Повторить" : edit ? "Сохранить изменения" : kinds[kind].add}
			</button>
			{feedback}
		</form>
	);
}
export function Success({
	last,
	show,
	undo,
	clear,
	context,
}: {
	last: Feedback | null;
	show: OpenEntry;
	undo: Undo;
	clear: () => void;
	context: string;
}) {
	const { busy, offline } = useAccounting();
	if (!last) return null;
	const { row, message, canUndo, error } = last;
	const detail = row && nameOf(row) + " · " + value(row);
	return (
		<div className="feedback">
			<div>
				<Check size={16} aria-hidden />
				<span role="status" className={row ? "sr-only" : undefined}>
					{message}
					{row && " · " + detail + " · " + numeric(row.occurredOn)}
				</span>
				{row && (
					<div className="quick-actions">
						<button
							className="saved-link"
							type="button"
							aria-description="Показать запись"
							title={message + " · " + detail + " · " + numeric(row.occurredOn)}
							onClick={() => show(row)}
							disabled={busy}
						>
							<span className="item-name">{nameOf(row)}</span>
							<span>· {value(row)}</span>
						</button>
						{canUndo && (
							<button type="button" className="undo" onClick={undo} disabled={busy || offline}>
								<Undo2 size={15} />
								{error ? "Повторить отмену" : "Отменить"}
							</button>
						)}
					</div>
				)}
				<button className="dismiss" type="button" aria-label="Скрыть сообщение" disabled={busy} onClick={clear}>
					<X size={16} />
				</button>
			</div>
			{context && <p className="context">{context}</p>}
			{error && (
				<p role="alert" className="issue">
					{error}
				</p>
			)}
		</div>
	);
}

export function EntryDialog({
	row,
	editing = false,
	close,
	onChange,
	canUndo,
	undo,
	repeat,
	hasDraft,
}: {
	row: Entry;
	editing: boolean;
	close: () => void;
	onChange: (message: string, row: Entry | null) => void;
	canUndo: boolean;
	undo: Undo;
	repeat: Change<Entry>;
	hasDraft: boolean;
}) {
	const { busy, offline, save, erase } = useAccounting();
	const ref = useRef<HTMLDialogElement>(null),
		[step, setStep] = useState(editing ? "edit" : "view");
	const [draft, setDraft] = useState(() => fromRow(row)),
		[error, setError] = useState("");
	const kind = row.kind;
	useLayoutEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	useEffect(() => {
		ref.current!.scrollTop = 0;
		ref.current?.querySelector("button")?.focus({ preventScroll: true });
	}, [step]);
	function view() {
		setStep("view");
		setError("");
	}
	async function remove() {
		if (busy || offline) return;
		setError("");
		try {
			await erase(row);
			onChange("Запись удалена", null);
		} catch (e) {
			setError(messageOf(e));
		}
	}
	return (
		<dialog
			className="record"
			ref={ref}
			aria-label={label(kind) + " №" + row.id}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) {
					if (step === "view") close();
					else view();
				}
			}}
			onClick={(e) => {
				if (e.target === ref.current && !busy) {
					const b = e.currentTarget.getBoundingClientRect();
					if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
				}
			}}
		>
			{step === "edit" ? (
				<EntryForm
					{...{ kind, draft, setDraft }}
					edit
					back={() => {
						setDraft(fromRow(row));
						view();
					}}
					save={async (input) => onChange("Запись обновлена", await save(input, row.id))}
				/>
			) : (
				<div className="record-inner">
					<div className="record-head">
						<Back onClick={step === "delete" ? view : close} disabled={busy} />
						<h2>
							{step === "delete"
								? "Удалить запись?"
								: step === "replace"
									? "Заменить черновик?"
									: label(kind)}
						</h2>
						<small title={"№ " + row.id}>№ {row.id.slice(-8)}</small>
					</div>
					<p className="record-name">{nameOf(row)}</p>
					<dl>
						<div>
							<dt>Дата</dt>
							<dd>{numeric(row.occurredOn)}</dd>
						</div>
						{"quantityKg" in row && (
							<div>
								<dt>Количество</dt>
								<dd>{kg(row.quantityKg)}</dd>
							</div>
						)}
						{kind === "sale" && (
							<div>
								<dt>Цена за кг</dt>
								<dd>{money(row.unitPriceCents)}</dd>
							</div>
						)}
						{kind !== "receipt" && (
							<div>
								<dt>Сумма</dt>
								<dd>{money(row.kind === "sale" ? row.totalCents : row.amountCents)}</dd>
							</div>
						)}
					</dl>
					{error && (
						<p role="alert" className="issue">
							{error}
						</p>
					)}
					{offline && <p className="issue">Нет сети. Изменения недоступны.</p>}
					{step === "replace" ? (
						<>
							<p>
								В разделе «{kinds[kind].label}» уже есть несохранённые данные. Копия заменит их. Дата
								новой операции — сегодня.
							</p>
							<div className="record-actions">
								<button onClick={view}>Оставить свой</button>
								<button className="solid" onClick={() => repeat(row)}>
									Заменить
								</button>
							</div>
						</>
					) : step === "delete" ? (
						<>
							<p>Запись исчезнет из журнала. Итоги будут пересчитаны.</p>
							<div className="record-actions">
								<button disabled={busy} onClick={view}>
									Отмена
								</button>
								<button disabled={busy || offline} className="red" onClick={remove}>
									{busy ? "Удаляем…" : "Удалить запись"}
								</button>
							</div>
						</>
					) : (
						<>
							<button
								className="copy-line"
								onClick={() => (hasDraft ? setStep("replace") : repeat(row))}
								disabled={busy}
							>
								<Copy size={16} />
								Создать по образцу
							</button>
							{canUndo && (
								<button
									className="undo-line"
									disabled={busy || offline}
									onClick={async () => {
										const err = await undo();
										if (err) setError(err);
									}}
								>
									<Undo2 size={16} />
									Отменить добавление
								</button>
							)}
							<div className="record-actions">
								<button
									className="danger"
									onClick={() => {
										setError("");
										setStep("delete");
									}}
									disabled={busy || offline}
								>
									<Trash2 size={16} />
									Удалить
								</button>
								<button className="solid" disabled={busy || offline} onClick={() => setStep("edit")}>
									<Pencil size={16} />
									Исправить
								</button>
							</div>
						</>
					)}
				</div>
			)}
		</dialog>
	);
}
