import { useState, useRef, useLayoutEffect } from "react";
import { Pencil, ChevronRight, Search, X } from "lucide-react";
import {
	period,
	within,
	nameOf,
	offset,
	type Choice,
	type Kind,
	type Entry,
	type Draft,
	type Change,
	type Input,
	type OpenEntry,
	type Feedback,
	type Undo,
} from "./model";
import { useAccounting, useEntries, RequestState } from "./accounting";
import {
	Period,
	SearchBox,
	Pager,
	kinds,
	kg,
	money,
	numeric,
	value,
	date,
	label,
	journalDayKey,
	norm,
	plural,
	useNarrow,
} from "./ui";
import { EntryForm, Success, blank } from "./form";

const saleTerms = (e: Extract<Entry, { kind: "sale" }>) => kg(e.quantityKg) + " × " + money(e.unitPriceCents) + "/кг";
const weekdays = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
function MobileJournal({
	rows,
	all,
	latest,
	show,
}: {
	rows: Entry[];
	all: boolean;
	latest: string | undefined;
	show: OpenEntry;
}) {
	const { today } = useAccounting();
	const yesterday = offset(today, -1);
	const days = new Map<string, Entry[]>();
	for (const row of rows) {
		if (!days.has(row.occurredOn)) days.set(row.occurredOn, []);
		days.get(row.occurredOn)!.push(row);
	}
	return (
		<div className="grouped">
			{Array.from(days, ([day, items]) => {
				const hint =
					day === today
						? "сегодня"
						: day === yesterday
							? "вчера"
							: day.slice(0, 4) !== today.slice(0, 4)
								? day.slice(0, 4)
								: weekdays[new Date(day).getUTCDay()];
				return (
					<div key={day} className="journal-day" role="group" aria-label={numeric(day)}>
						<h3>
							<time dateTime={day} title={numeric(day)}>
								{date(day)}
								<small>{hint}</small>
							</time>
						</h3>
						<div>
							{items.map((e) => (
								<button
									key={e.id}
									className={"ledger-mobile" + (latest === e.id ? " just-saved" : "")}
									data-id={e.id}
									onClick={() => show(e)}
								>
									<span className="item-name">{nameOf(e)}</span>
									<strong>{value(e)}</strong>
									{(all || e.kind === "sale") && (
										<small>
											{all && <span className={"type " + e.kind}>{label(e.kind)}</span>}
											{e.kind === "sale" && (
												<span>
													{kg(e.quantityKg)} × {money(e.unitPriceCents)}/кг
												</span>
											)}
										</small>
									)}
									<ChevronRight size={14} />
								</button>
							))}
						</div>
					</div>
				);
			})}
		</div>
	);
}

type LedgerProps = {
	visible: boolean;
	choice: Choice;
	change: Change<Choice>;
	kind: Kind;
	drafts: Partial<Record<Kind, Draft>>;
	update: Change<Draft>;
	save: (input: Input) => Promise<void>;
	last: Feedback | null;
	clear: () => void;
	show: OpenEntry;
	undo: Undo;
	all: boolean;
	setAll: Change<boolean>;
	current: number;
	setCurrent: Change<number>;
	query: string;
	setQuery: Change<string>;
};
export function Ledger({
	visible: shown,
	choice,
	change,
	kind,
	drafts,
	update,
	save,
	last,
	clear,
	show,
	undo,
	all,
	setAll,
	current,
	setCurrent,
	query,
	setQuery,
}: LedgerProps) {
	const { today } = useAccounting();
	const request = useEntries(choice, shown);
	const small = useNarrow(760),
		[search, toggleSearch] = useState(false);
	const range = period(choice, today);
	const list = (request.data ?? []).filter((e) => all || e.kind === kind);
	const filter = norm(query);
	const dateKey = journalDayKey(filter);
	const results = filter
		? list.filter((e) =>
				dateKey
					? e.occurredOn.endsWith(dateKey) || norm(nameOf(e)).includes(filter)
					: norm([nameOf(e), numeric(e.occurredOn), e.id, label(e.kind)].join(" ")).includes(filter),
			)
		: list;
	function metric(rows: Entry[]) {
		if (all) return plural(rows.length);
		const total = rows.reduce(
			(n, e) =>
				n +
				(e.kind === "receipt"
					? Math.round(e.quantityKg * 1000)
					: e.kind === "sale"
						? e.totalCents
						: e.amountCents),
			0,
		);
		return kind === "receipt" ? kg(total / 1000) : money(total);
	}
	const periodValue = metric(list);
	const limit = small ? 12 : 20;
	const page = Math.max(0, Math.min(current, Math.ceil(results.length / limit) - 1));
	const visible = results.slice(small ? 0 : page * limit, (page + 1) * limit);
	const sale = kind === "sale" && !all;
	const top = useRef<HTMLElement>(null),
		body = useRef<HTMLDivElement>(null);
	const stacked = useNarrow(959);
	const focusNext = useRef<{ id: string; jump?: boolean } | null>(null);
	function backToStart() {
		top.current?.scrollIntoView({ block: "start" });
		top.current?.querySelector<HTMLButtonElement>(".switch-all")?.focus({ preventScroll: true });
	}
	function go(i: number) {
		setCurrent(i);
		if (stacked) top.current?.scrollIntoView({ block: "start" });
		if (body.current) body.current.scrollTop = 0;
	}
	function jumpTo(index: number) {
		const id = results[index * limit]!.id;
		if (index <= page) focusRow(id, true);
		else {
			focusNext.current = { id, jump: true };
			setCurrent(index);
		}
	}
	function focusRow(id: string, jump = false) {
		const row = body.current?.querySelector<HTMLElement>('[data-id="' + id + '"]');
		row?.focus({ preventScroll: true });
		if (jump) row?.scrollIntoView({ block: "center" });
	}
	function more() {
		focusNext.current = { id: results[visible.length]!.id };
		setCurrent(page + 1);
	}
	useLayoutEffect(() => {
		if (focusNext.current == null) return;
		const { id, jump } = focusNext.current;
		focusNext.current = null;
		focusRow(id, jump);
	}, [page]);
	function find(s: string) {
		setQuery(s);
		setCurrent(0);
		if (body.current) body.current.scrollTop = 0;
	}
	useLayoutEffect(() => {
		if (body.current) body.current.scrollTop = 0;
	}, [kind, all, choice]);
	const context =
		last?.row && choice.detailPeriod !== "all" && !within(last.row, range)
			? "Дата записи вне выбранного периода."
			: last?.row && !all && last.row.kind !== kind
				? "Запись в разделе «" + kinds[last.row.kind].plural + "»."
				: last?.row && filter && !results.some((r) => r.id === last.row?.id)
					? "Запись скрыта поиском."
					: "";
	const form = (
		<EntryForm
			key={kind}
			kind={kind}
			draft={drafts[kind] || blank()}
			setDraft={update}
			save={save}
			feedback={<Success {...{ last, clear, show, undo, context }} />}
		/>
	);
	const latest = last?.row?.id;
	return (
		<div className="ledger-layout">
			{form}
			<section className="panel journal" id="journal" ref={top} aria-label="Журнал">
				<div className="journal-title">
					<div>
						<h2>{all ? "Все операции" : kinds[kind].plural}</h2>
						<button
							aria-pressed={all}
							className="switch-all"
							onClick={() => {
								setAll(!all);
								setCurrent(0);
							}}
						>
							{all ? "Только " + kinds[kind].plural.toLowerCase() : "Все типы"}
						</button>
						<button
							className="icon"
							aria-label="Поиск в журнале"
							aria-expanded={search || !!query}
							onClick={() => {
								if (search || query) {
									toggleSearch(false);
									find("");
								} else toggleSearch(true);
							}}
						>
							{search || query ? <X size={18} /> : <Search size={18} />}
						</button>
					</div>
					<Period
						choice={choice}
						onChange={(c) => {
							change(c);
							setCurrent(0);
						}}
					/>
				</div>
				{(search || query) && <SearchBox query={query} onChange={find} placeholder="Название, дата или №" />}
				{request.isError || !request.data ? (
					<RequestState error={request.isError} retry={() => void request.refetch()} />
				) : (
					<>
						<div className="period-total">
							<span>
								Итого<span className="period-suffix"> за период</span>
								{!all && <small> · {plural(list.length)}</small>}
							</span>
							<strong className={periodValue.length > 13 ? "long-total" : undefined}>
								{periodValue}
							</strong>
						</div>
						{filter && (
							<div role="status" className="search-total">
								<span>
									Найдено {results.length} из {list.length}
								</span>
								{!all && <b>{metric(results)}</b>}
							</div>
						)}
						<div className="journal-scroll" ref={body}>
							{!visible.length ? (
								<p className="empty">
									{filter ? "Поиск не дал результатов." : "За выбранный период операций нет."}
									<button
										className="text-action"
										onClick={() =>
											filter ? find("") : (change({ detailPeriod: "all" }), setCurrent(0))
										}
									>
										{filter ? "Очистить поиск" : "Показать все даты"}
									</button>
								</p>
							) : small ? (
								<MobileJournal rows={visible} all={all} latest={latest} show={show} />
							) : (
								<table className={"journal-table " + (all ? "all" : kind)}>
									<thead>
										<tr>
											<th scope="col">Дата</th>
											{all && <th scope="col">Тип</th>}
											<th scope="col">
												{!all && kind === "transfer" ? "Кому / комментарий" : "Наименование"}
											</th>
											{sale && (
												<>
													<th scope="col">Количество</th>
													<th scope="col">Цена за кг</th>
												</>
											)}
											<th scope="col">
												{all ? "Сумма / кол-во" : kind === "receipt" ? "Количество" : "Сумма"}
											</th>
											<th scope="col">
												<span className="sr-only">Действия</span>
											</th>
										</tr>
									</thead>
									<tbody>
										{visible.map((e, i) => (
											<tr
												data-same-day={e.occurredOn === visible[i - 1]?.occurredOn || undefined}
												key={e.id}
												data-id={e.id}
												className={latest === e.id ? "just-saved" : ""}
												onClick={(event) => {
													if (!(event.target as Element).closest("button"))
														event.currentTarget.querySelector("button")?.click();
												}}
											>
												<td>
													<time dateTime={e.occurredOn}>{numeric(e.occurredOn)}</time>
												</td>
												{all && (
													<td>
														<span className={"type " + e.kind}>{label(e.kind)}</span>
													</td>
												)}
												<th scope="row">
													<button
														title={nameOf(e)}
														onClick={() => show(e)}
														aria-description={"Открыть запись № " + e.id}
													>
														<span className="item-name">{nameOf(e)}</span>
														{all && e.kind === "sale" && <small>{saleTerms(e)}</small>}
													</button>
												</th>
												{sale && e.kind === "sale" && (
													<>
														<td>{kg(e.quantityKg)}</td>
														<td>{money(e.unitPriceCents)}</td>
													</>
												)}
												<td>
													<b>
														{all || e.kind === "receipt"
															? value(e)
															: money(e.kind === "sale" ? e.totalCents : e.amountCents)}
													</b>
												</td>
												<td>
													<button
														className="icon"
														aria-label={"Исправить запись № " + e.id}
														title="Исправить"
														onClick={() => show(e, true)}
													>
														<Pencil size={15} />
													</button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							)}
						</div>
						<Pager
							mobile={small}
							more={more}
							top={backToStart}
							jumpTo={jumpTo}
							page={page}
							go={go}
							limit={limit}
							rows={results}
						/>
					</>
				)}
			</section>
		</div>
	);
}
