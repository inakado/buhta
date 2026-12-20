import { useState, useMemo } from "react";
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";
import { ArrowRight, Check, ChevronLeft, ChevronRight, ChevronDown, ChartColumn, Table2 } from "lucide-react";
import { offset, type Entry, type Range } from "./model";
import type { CSSProperties, KeyboardEvent } from "react";
type Point = { from: string; to: string; revenue: number; cost: number; transfer: number };
type Step = "day" | "week" | "month";
import { date, dateRange, numeric, money, useNarrow } from "./ui";

const series = [
	["revenue", "Выручка", "var(--revenue)"],
	["cost", "Затраты", "var(--cost)"],
	["transfer", "Передача", "var(--transfer)"],
] as const;
const monthName = (d: string) =>
	new Date(d).toLocaleDateString("ru-RU", { month: "short", timeZone: "UTC" }).replace(".", "");
const axis = (n: number) => {
	const unit: [number, string] =
		n >= 1e11 ? [1e11, " млрд"] : n >= 1e8 ? [1e8, " млн"] : n >= 1e5 ? [1e5, " тыс"] : [100, ""];
	return +(n / unit[0]).toFixed(2) + unit[1];
};
function points(entries: Entry[], range: Range) {
	const map = new Map<string, Point>();
	for (let day = range.dateFrom; day <= range.dateTo; day = offset(day, 1))
		map.set(day, { from: day, to: day, cost: 0, transfer: 0, revenue: 0 });
	for (const e of entries) {
		const r = map.get(e.occurredOn);
		if (!r) continue;
		if (e.kind === "sale") r.revenue += e.totalCents;
		if (e.kind === "expense") r.cost += e.amountCents;
		if (e.kind === "transfer") r.transfer += e.amountCents;
	}
	return [...map.values()];
}
function group(days: Point[], mode: Step) {
	if (mode === "day") return days;
	const buckets: (Point & { key: string })[] = [];
	for (const day of days) {
		const key =
			mode === "week" ? offset(day.from, -((new Date(day.from).getUTCDay() + 6) % 7)) : day.from.slice(0, 7);
		if (buckets.at(-1)?.key !== key)
			buckets.push({ key, from: day.from, to: day.to, revenue: 0, cost: 0, transfer: 0 });
		const b = buckets.at(-1)!;
		b.to = day.to;
		for (const [k] of series) b[k] += day[k];
	}
	return buckets;
}
function Exact({ point, active }: { point: Point; active: (typeof series)[number][] }) {
	return (
		<div className="chart-values">
			<strong>{point.from === point.to ? numeric(point.from) : dateRange(point.from, point.to)}</strong>
			{active.map(([k, t, c]) => (
				<div key={k}>
					<i style={{ background: c }} />
					{t}
					<b>{money(point[k])}</b>
				</div>
			))}
		</div>
	);
}
export function Graph({
	entries,
	range,
	shown,
	journal,
}: {
	entries: Entry[];
	range: Range;
	shown: boolean;
	journal: () => void;
}) {
	const small = useNarrow(760);
	const [expanded, setExpanded] = useState(false),
		[checked, setChecked] = useState(["revenue"]),
		[table, setTable] = useState(false);
	const { dateFrom, dateTo } = range;
	const initial = { dateFrom, dateTo, step: null as Step | null, newer: 0, focus: null as string | null };
	const [view, setView] = useState(initial);
	if (view.dateFrom !== dateFrom || view.dateTo !== dateTo) setView(initial);
	const days = useMemo(() => points(entries, { dateFrom, dateTo }), [entries, dateFrom, dateTo]);
	const long = days.length > 31;
	const mode = long ? view.step ?? (days.length > 155 ? "month" : "week") : "day";
	const grouped = group(days, mode);
	const active = series.filter(([k]) => checked.includes(k));
	const limit = table ? 7 : small && active.length > 1 ? 14 : 31;
	// При повороте экрана сохраняем видимой дату, а не номер страницы прежней ширины.
	const page = Math.floor(Math.min(view.newer, Math.max(0, grouped.length - 1)) / limit);
	const end = grouped.length - page * limit,
		start = Math.max(0, end - limit);
	const data = grouped.slice(start, end);
	const index = data.findIndex((point) => point.from === view.focus);
	const selected = index < 0 ? null : index;
	function select(position: number | null) {
		const focus = position === null ? null : data[position]?.from ?? null;
		setView((current) => (current.focus === focus ? current : { ...current, focus }));
	}
	function showPage(number: number, step = view.step) {
		setView({ dateFrom, dateTo, step, newer: number * limit, focus: null });
	}
	const visible = shown && (expanded || !small);
	const single = data.length === 1;
	const peak = Math.max(0, ...data.flatMap((r) => active.map(([k]) => r[k])));
	const showPages = grouped.length > limit;
	const axisWidth = small ? (peak >= 1e8 ? 74 : 59) : 74;
	const gap = data.length <= 5 ? 7 : data.length <= 14 ? 3 : 1;
	const desc = mode === "month" ? "По месяцам" : mode === "week" ? "По неделям" : "По дням";
	function key(e: KeyboardEvent<HTMLDivElement>) {
		if (!["ArrowRight", "ArrowLeft", "Home", "End", "Escape"].includes(e.key)) return;
		e.preventDefault();
		e.stopPropagation();
		select(
			e.key === "Escape"
				? null
				: e.key === "Home"
					? 0
					: e.key === "End"
						? data.length - 1
						: Math.min(data.length - 1, Math.max(0, (selected ?? 0) + (e.key === "ArrowRight" ? 1 : -1))),
		);
	}
	function x(d: string) {
		return mode === "month" ? monthName(d) : small ? numeric(d).slice(0, 5) : date(d);
	}
	return (
		<section className="panel graph" aria-label="Денежные операции">
			<div className="panel-title">
				{small ? (
					<button className="graph-open" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
						<ChartColumn size={18} />
						Денежные операции
						<ChevronDown size={18} />
					</button>
				) : (
					<h2>
						Денежные операции <small className="unit">₽</small>
					</h2>
				)}
				{small && !expanded && (
					<button className="text-action" onClick={journal}>
						Журнал
						<ArrowRight size={15} />
					</button>
				)}
				{visible && (
					<button
						className="text-action"
						aria-pressed={table}
						aria-label={table ? "График" : "Таблица"}
						onClick={() => {
							setTable(!table);
							showPage(0);
						}}
					>
						{table ? <ChartColumn size={16} /> : <Table2 size={16} />}
						<span>{table ? "График" : "Таблица"}</span>
					</button>
				)}
			</div>
			{visible && (
				<>
					<div className="chart-tools">
						<div className="legend" aria-label="Показатели графика" role="group">
							{series.map(([k, t, c]) => (
								<button
									key={k}
									aria-pressed={checked.includes(k)}
									style={{ "--series": c } as CSSProperties}
									onClick={() => {
										setChecked(
											checked.includes(k) ? checked.filter((s) => s !== k) : [...checked, k],
										);
										showPage(0);
									}}
								>
									<i>
										<Check size={12} strokeWidth={3} />
									</i>
									{t}
								</button>
							))}
						</div>
						{long && (
							<select
								aria-label="Шаг графика"
								value={mode}
								onChange={(e) => showPage(0, e.target.value as Step)}
							>
								<option value="day">По дням</option>
								<option value="week">По неделям</option>
								<option value="month">По месяцам</option>
							</select>
						)}
					</div>
					{showPages && (
						<div className="chart-pages">
							<button
								aria-label="Раньше"
								disabled={!start}
								onClick={() => showPage(page + 1)}
							>
								<ChevronLeft size={17} />
							</button>
							{dateRange(data[0]!.from, data.at(-1)!.to)}
							<button
								aria-label="Позже"
								disabled={!page}
								onClick={() => showPage(page - 1)}
							>
								<ChevronRight size={17} />
							</button>
						</div>
					)}
					{!active.length ? (
						<p className="empty">Выберите показатель над графиком.</p>
					) : table ? (
						<div className="exact-table">
							{data.map((r) => (
								<Exact key={r.from} point={r} active={active} />
							))}
						</div>
					) : !peak ? (
						<p className="empty">За этот период нет выбранных денежных операций.</p>
					) : (
						<div
							className="plot"
							tabIndex={0}
							role="group"
							aria-label={
								"Денежные операции, рубли. " +
								desc +
								". Для чтения сумм используйте стрелки вправо и влево."
							}
							onKeyDownCapture={key}
							onFocus={(e) => {
								if (e.currentTarget.matches(":focus-visible")) select(0);
							}}
							onBlur={() => select(null)}
							onPointerMove={(e) => {
								if (e.pointerType === "mouse" && selected !== null) select(null);
							}}
						>
							<ResponsiveContainer width="100%" height="100%" minWidth={1}>
								<BarChart
									data={data}
									accessibilityLayer={false}
									margin={{ top: 12, left: 0, right: 10, bottom: 0 }}
									barCategoryGap={active.length > 1 ? "9%" : "16%"}
									barGap={gap}
								>
									<CartesianGrid vertical={false} stroke="#e1e7e9" strokeDasharray="3 4" />
									<YAxis
										width={axisWidth}
										axisLine={false}
										tickLine={false}
										tickMargin={9}
										tick={{ fontSize: small ? 11 : 12, fill: "#55636a" }}
										tickFormatter={(n) => String(axis(n)).replace(".", ",")}
										tickCount={5}
										allowDecimals={false}
									/>
									<XAxis
										dataKey="from"
										axisLine={{ stroke: "#dbe1e3" }}
										tickLine={false}
										tickMargin={10}
										height={32}
										tick={{ fill: "#55636a", fontSize: small ? 11 : 12 }}
										minTickGap={small ? 14 : 24}
										interval="preserveStartEnd"
										tickFormatter={single ? date : x}
									/>
									<Tooltip
										cursor={{ fill: "var(--hover-row)" }}
										isAnimationActive={false}
										content={({ active: shown, payload }) =>
											shown && selected === null && payload?.length ? (
												<Exact point={payload[0]!.payload} active={active} />
											) : null
										}
									/>
									{active.map(([k, t, c]) => (
										<Bar
											key={k}
											name={t}
											dataKey={k}
											fill={c}
											maxBarSize={single ? 54 : data.length <= 7 ? 36 : 24}
											radius={active.length === 1 ? [4, 4, 0, 0] : [2, 2, 0, 0]}
											isAnimationActive={false}
										/>
									))}
								</BarChart>
							</ResponsiveContainer>
							{selected !== null && data[selected] && (
								<>
									<div
										className="marker"
										style={{
											left:
												"calc(" +
												axisWidth +
												"px + (100% - " +
												(axisWidth + 10) +
												"px) * " +
												(selected + 0.5) / data.length +
												")",
										}}
									/>
									<div
										role="status"
										className={"read-value " + (selected < data.length / 2 ? "right" : "")}
									>
										<Exact point={data[selected]} active={active} />
									</div>
								</>
							)}
						</div>
					)}
				</>
			)}
		</section>
	);
}
