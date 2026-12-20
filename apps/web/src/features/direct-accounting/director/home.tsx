import { useState, useLayoutEffect, useRef } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
	Check,
	ArrowRight,
	ArrowDown,
	ArrowUp,
	ChevronsUpDown,
	ChevronDown,
	X,
	ChevronRight,
	Search,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { DirectAccountingProductStatistics as Product, DirectAccountingPeriodTotal } from "@buhta/shared";
import { getDirectAccountingStatistics } from "../../../lib/api-client";
import { nameOf, statisticsQuery, type Choice, type Change, type Entry, type OpenEntry } from "./model";
import { useAccounting, useEntries, RequestState } from "./accounting";
import { Graph } from "./chart";
import { Period, SearchBox, norm, kg, money, date, numeric, value, label, useNarrow } from "./ui";

function Summary({ s, end }: { s: DirectAccountingPeriodTotal; end: string }) {
	const cells: [string, string][] = [
		["Остаток на " + date(end), kg(s.balanceQuantityKg)],
		["Выручка", money(s.revenueCents)],
		["Затраты", money(s.expensesCents)],
		["Передано", money(s.transfersCents)],
		["Приход", kg(s.receivedQuantityKg)],
		["Продано", kg(s.quantityKg)],
	];
	return (
		<dl className="totals panel" aria-label="Итоги выбранного периода">
			{cells.map(([t, v]) => (
				<div key={t}>
					<dt>{t}</dt>
					<dd className={v.length > 15 ? "big" : ""}>{v}</dd>
				</div>
			))}
		</dl>
	);
}
function Recent({ entries, show, journal }: { entries: Entry[]; show: OpenEntry; journal: () => void }) {
	const small = useNarrow(760);
	return (
		<section className="panel recent">
			<div className="panel-title">
				<h2>Последние операции</h2>
				<button onClick={journal} className="text-action">
					Журнал <ArrowRight size={16} />
				</button>
			</div>
			<div className="recent-line recent-head" aria-hidden>
				<span>Дата</span>
				<span>Тип</span>
				<span>Описание</span>
				<span>Сумма / кол-во</span>
			</div>
			{entries.slice(0, small ? 3 : 7).map((e) => (
				<button className="recent-line" key={e.id} onClick={() => show(e)} data-id={e.id} title={nameOf(e)}>
					<time dateTime={e.occurredOn} title={numeric(e.occurredOn)}>
						{date(e.occurredOn)}
					</time>
					<span className={"type " + e.kind}>{label(e.kind)}</span>
					<span className="recent-name">
						<span className="item-name">{nameOf(e)}</span>
						{e.kind === "sale" && <small> · {kg(e.quantityKg)}</small>}
					</span>
					<b>{value(e)}</b>
					<ChevronRight size={15} />
				</button>
			))}
			{!entries.length && <p className="empty">За выбранный период нет операций.</p>}
		</section>
	);
}
const cols = [
	["productName", "Товар"],
	["receivedQuantityKg", "Приход"],
	["quantityKg", "Продано"],
	["revenueCents", "Выручка"],
	["balanceQuantityKg", "Остаток"],
] as const;
type Sort = [keyof Product, number];
function Balance({ amount }: { amount: number }) {
	return (
		<span className="balance-value">
			<b>{kg(amount)}</b>
			{amount < 0 && <small className="balance-note">Расхождение</small>}
		</span>
	);
}
const metrics = cols.slice(1, 4);
const measure = (r: Product, key: keyof Product) => (key === "revenueCents" ? money(r[key]) : kg(Number(r[key])));
const numberOnly = (s: string) => s.replace(/\s(кг|₽)$/u, "");

function CompactProducts({ rows, sort, order }: { rows: Product[]; sort: Sort; order: Change<Sort> }) {
	const [metric, choose] = useState<keyof Product>("revenueCents");
	const [expanded, expand] = useState<string | null>(null);
	const activeName = useRef<HTMLSpanElement>(null);
	const [clipped, setClipped] = useState(false);
	useLayoutEffect(() => {
		const el = activeName.current;
		if (!el) return;
		const check = () => setClipped(el.scrollWidth > el.clientWidth + 1);
		check();
		const observer = new ResizeObserver(check);
		observer.observe(el);
		return () => observer.disconnect();
	}, [expanded, rows.length, metric]);
	const [col, dir] = sort;
	const title = metrics.find(([key]) => key === metric)![1];
	function heading(key: keyof Product, text: string) {
		const active = key === col,
			Icon = dir === 1 ? ArrowUp : ArrowDown;
		return (
			<th scope="col" aria-sort={active ? (dir === 1 ? "ascending" : "descending") : "none"}>
				<button onClick={() => order([key, active ? -dir : key === "productName" ? 1 : -1])}>
					{text}
					{active && <Icon size={12} />}
				</button>
			</th>
		);
	}
	return (
		<table className="compact-products" aria-label="Остатки по товарам">
			<thead>
				<tr>
					{heading("productName", "Товар")}
					<th scope="col">
						<label className="metric-choice">
							{title}, {metric === "revenueCents" ? "₽" : "кг"}
							<ChevronDown size={13} />
							<select
								value={metric}
								aria-label="Показатель по товарам"
								onChange={(e) => choose(e.target.value as keyof Product)}
							>
								{metrics.map(([k, t]) => (
									<option key={k} value={k}>
										{t}, {k === "revenueCents" ? "₽" : "кг"}
									</option>
								))}
							</select>
						</label>
					</th>
					{heading("balanceQuantityKg", "Остаток, кг")}
				</tr>
			</thead>
			{rows.map((r) => {
				const name = r.productName,
					open = name === expanded;
				return (
					<tbody key={name} className={open ? "is-open" : undefined}>
						<tr className="stock-row" onClick={() => expand(open ? null : name)}>
							<th scope="row">
								<button type="button" aria-expanded={open} title={name}>
									<span ref={open ? activeName : null} className="stock-name">
										{name}
									</span>
								</button>
							</th>
							<td>{numberOnly(measure(r, metric))}</td>
							<td>
								<b>{numberOnly(kg(r.balanceQuantityKg))}</b>
								{r.balanceQuantityKg < 0 && <small className="balance-note">Расхождение</small>}
							</td>
						</tr>
						{open && (
							<tr className="stock-detail">
								<td colSpan={3}>
									{clipped && <p>{name}</p>}
									<dl>
										{metrics
											.filter(([k]) => k !== metric)
											.map(([k, t]) => (
												<div key={k}>
													<dt>{t}</dt>
													<dd>{measure(r, k)}</dd>
												</div>
											))}
									</dl>
								</td>
							</tr>
						)}
					</tbody>
				);
			})}
		</table>
	);
}

function Products({ rows, hidden }: { rows: Product[]; hidden: boolean }) {
	const [sort, order] = useState<Sort>(["balanceQuantityKg", -1]);
	const [negativeOnly, setNegativeOnly] = useState(false),
		[query, setQuery] = useState(""),
		[search, setSearch] = useState(false);
	const narrow = useNarrow(680);
	const [col, dir] = sort;
	const [showAll, setShowAll] = useState(false),
		[searchAll, setSearchAll] = useState(true);
	const term = norm(query);
	const all = term ? searchAll : showAll;
	const hasZeros = rows.some((r) => r.balanceQuantityKg === 0);
	const matches = rows.filter(
		(r) => (!negativeOnly || r.balanceQuantityKg < 0) && norm(r.productName).includes(term),
	);
	const stocked = matches.filter((r) => r.balanceQuantityKg !== 0);
	const result = (all ? matches : stocked).sort(
		(a, b) => dir * (col === "productName" ? a[col].localeCompare(b[col], "ru") : a[col] - b[col]),
	);
	const choose = term ? setSearchAll : setShowAll;
	const onlyZeros = matches.length > 0 && !result.length;
	return (
		<section className="panel products" hidden={hidden}>
			<div className="panel-title">
				<h2>Остатки по товарам</h2>
				{hasZeros && !negativeOnly && (
					<Popover.Root>
						<Popover.Trigger
							type="button"
							className="stock-scope"
							title="Показать или скрыть нулевые остатки"
							aria-description="Отображение нулевых остатков"
						>
							{all ? "Все " + matches.length : stocked.length + " из " + matches.length}
							<ChevronDown size={14} />
						</Popover.Trigger>
						<Popover.Portal>
							<Popover.Content
								align="end"
								sideOffset={4}
								collisionPadding={10}
								className="stock-options"
								aria-label="Отображение остатков"
							>
								{[false, true].map((flag) => (
									<Popover.Close key={String(flag)} asChild>
										<button type="button" aria-pressed={all === flag} onClick={() => choose(flag)}>
											<Check size={15} />
											{flag ? "Все" : "С остатком"}
											<span>{flag ? matches.length : stocked.length}</span>
										</button>
									</Popover.Close>
								))}
							</Popover.Content>
						</Popover.Portal>
					</Popover.Root>
				)}
				<button
					className="icon"
					aria-label="Поиск товара"
					title="Поиск и фильтр"
					aria-expanded={search}
					onClick={() => {
						setSearch(!search);
						setQuery("");
						setNegativeOnly(false);
					}}
				>
					{search ? <X size={17} /> : <Search size={17} />}
				</button>
			</div>
			{search && (
				<div className="stock-filters">
					<SearchBox
						query={query}
						onChange={(v) => {
							setQuery(v);
							setSearchAll(true);
						}}
						placeholder="Найти товар"
					/>
					<label>
						<input
							type="checkbox"
							checked={negativeOnly}
							onChange={(e) => setNegativeOnly(e.target.checked)}
						/>
						Только расхождения
					</label>
				</div>
			)}
			{!narrow ? (
				<table>
					<thead>
						<tr>
							{cols.map(([k, t]) => {
								const Icon = k !== col ? ChevronsUpDown : dir === 1 ? ArrowUp : ArrowDown;
								return (
									<th
										scope="col"
										key={k}
										aria-sort={k === col ? (dir > 0 ? "ascending" : "descending") : "none"}
									>
										<button
											onClick={() => order([k, k === col ? -dir : k === "productName" ? 1 : -1])}
										>
											<Icon size={14} />
											{t}
										</button>
									</th>
								);
							})}
						</tr>
					</thead>
					<tbody>
						{result.map((r) => (
							<tr key={r.productName}>
								<th scope="row">{r.productName}</th>
								<td>{kg(r.receivedQuantityKg)}</td>
								<td>{kg(r.quantityKg)}</td>
								<td>{money(r.revenueCents)}</td>
								<td>
									<Balance amount={r.balanceQuantityKg} />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			) : (
				<CompactProducts rows={result} sort={sort} order={order} />
			)}
			{onlyZeros ? (
				<p className="empty">
					Все остатки нулевые.
					<button className="text-action" onClick={() => choose(true)}>
						Показать все ({matches.length})
					</button>
				</p>
			) : (
				!result.length && (
					<p className="empty">
						{!rows.length ? "Нет товарных операций и остатков." : "Нет совпадений."}
						{(negativeOnly || query) && (
							<button
								className="text-action"
								onClick={() => {
									setNegativeOnly(false);
									setQuery("");
								}}
							>
								Сбросить фильтр
							</button>
						)}
					</p>
				)
			)}
		</section>
	);
}
export function Home({
	choice,
	setChoice,
	show,
	journal,
	visible,
}: {
	choice: Choice;
	setChoice: Change<Choice>;
	show: OpenEntry;
	journal: () => void;
	visible: boolean;
}) {
	const { today, userId } = useAccounting();
	const query = statisticsQuery(choice, today);
	const { data: stats, isError: statsError, refetch: reloadStats } = useQuery({
		queryKey: ["direct-accounting", userId, "statistics", query],
		queryFn: () => getDirectAccountingStatistics(query),
		enabled: visible,
	});
	const list = useEntries(choice, visible);
	const retry = () => {
		void reloadStats();
		void list.refetch();
	};
	const summary = statsError ? undefined : stats;
	const ready = !!summary && !!list.data && !list.isError;
	return (
		<div className="home-body">
			<Period choice={choice} onChange={setChoice} />
			{summary ? (
				<Summary s={summary.selection} end={summary.filters.dateTo} />
			) : (
				<RequestState error={statsError} retry={retry} />
			)}
			{summary && !ready && <RequestState error={list.isError} retry={() => void list.refetch()} />}
			<div className="activity" hidden={!ready}>
				<Graph
					entries={list.data ?? []}
					range={summary?.filters ?? { dateFrom: today, dateTo: today }}
					shown={visible && ready}
					journal={journal}
				/>
				<Recent entries={list.data ?? []} show={show} journal={journal} />
			</div>
			<Products rows={summary?.byProduct ?? []} hidden={!summary} />
		</div>
	);
}
