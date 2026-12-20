"use client";
import { type ReactNode, useState, useRef, useEffect, useLayoutEffect } from "react";
import { Gauge, NotebookPen, WifiOff, ArrowDown, ArrowUp } from "lucide-react";
import {
	type Kind,
	type Draft,
	type Entry,
	type Input,
	type Choice,
	type Feedback,
	type Change,
	messageOf,
} from "./model";
import { AccountingContext, useAccounting, useDirectorAccounting } from "./accounting";
import "./director.css";
import { kinds, month } from "./ui";
import { Home } from "./home";
import { Ledger } from "./ledger";
import { EntryDialog, blank, dirty, fromRow } from "./form";
type Tab = "home" | "ledger";
type Props = { tools: ReactNode; tab: Tab; setTab: Change<Tab> };
export function DirectorWorkspace({ userId, online, ...props }: Props & { userId: string; online: boolean }) {
	const accounting = useDirectorAccounting(userId, online);
	return (
		<AccountingContext.Provider value={accounting}>
			<Workspace {...props} />
		</AccountingContext.Provider>
	);
}

function Workspace({ tools, tab, setTab }: Props) {
	const { busy, offline, today, save: store, erase } = useAccounting();
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const sync = () => {
			const typing =
				innerWidth < 960 &&
				vv.scale === 1 &&
				innerHeight - vv.height > 110 &&
				document.activeElement instanceof HTMLInputElement;
			document.body.classList.toggle("director-typing", typing);
			if (typing) {
				document.body.style.setProperty("--visual", vv.height + "px");
				const input = document.activeElement;
				if (input && !input.closest("dialog,.new-range"))
					requestAnimationFrame(() => input.scrollIntoView({ block: "nearest" }));
			}
		};
		vv.addEventListener("resize", sync);
		document.addEventListener("focusin", sync);
		document.addEventListener("focusout", sync);
		return () => {
			vv.removeEventListener("resize", sync);
			document.removeEventListener("focusin", sync);
			document.removeEventListener("focusout", sync);
			document.body.classList.remove("director-typing");
			document.body.style.removeProperty("--visual");
		};
	}, []);
	const [home, setHome] = useState<Choice>(month),
		[choice, change] = useState<Choice>(month);
	const [drafts, setDrafts] = useState<Partial<Record<Kind, Draft>>>({}),
		[kind, setKind] = useState<Kind>("sale");
	const [last, setLast] = useState<Feedback | null>(null),
		[opened, open] = useState<{ row: Entry; editing: boolean } | null>(null);
	const [current, setCurrent] = useState(0),
		[query, setQuery] = useState(""),
		[all, setAll] = useState(false);
	const [status, tell] = useState(""),
		[deep, setDeep] = useState(false);
	const main = useRef<HTMLElement>(null),
		anchor = useRef<{ element: Element | null; y: number } | null>(null);
	const scroll = useRef({ home: 0, ledger: 0 }),
		target = useRef<string | null>(null);
	const lastOpened = useRef<Entry | null>(null);
	function toJournal() {
		document.getElementById("journal")?.scrollIntoView({ block: "start" });
	}
	function navigate(t: Tab) {
		if (tab === t) main.current!.scrollTop = 0;
		else setTab(t);
	}
	useLayoutEffect(() => {
		const box = main.current;
		if (!box) return;
		box.scrollTop = scroll.current[tab];
		if (target.current === "journal") {
			toJournal();
			target.current = null;
		}
	}, [tab]);
	useEffect(() => {
		if (!status) return;
		const t = setTimeout(() => tell(""), 4500);
		return () => clearTimeout(t);
	}, [status]);
	useEffect(() => {
		const pop = () => {
			const item = lastOpened.current;
			if (item && history.state?.record === item.id) {
				anchor.current = { element: document.activeElement, y: main.current!.scrollTop };
				open({ row: item, editing: false });
			} else open(null);
		};
		if (location.hash) pop();
		window.addEventListener("popstate", pop);
		return () => window.removeEventListener("popstate", pop);
	}, []);
	function journal() {
		setAll(true);
		change(home);
		setCurrent(0);
		setQuery("");
		target.current = "journal";
		setTab("ledger");
	}
	function show(row: Entry, editing = false) {
		lastOpened.current = row;
		if (busy) return;
		anchor.current = { element: document.activeElement, y: main.current!.scrollTop };
		history.pushState({ record: row.id }, "", location.pathname + location.search + "#" + row.kind + "-" + row.id);
		open({ row, editing });
	}
	function close() {
		if (history.state?.record) history.back();
		else if (location.hash) history.replaceState(null, "", location.pathname + location.search);
		open(null);
	}
	useLayoutEffect(() => {
		if (!opened && anchor.current) {
			const { element, y } = anchor.current;
			anchor.current = null;
			main.current!.scrollTop = y;
			if (element instanceof HTMLElement && element.isConnected) element.focus({ preventScroll: true });
		}
	}, [opened]);
	function update(draft: Draft) {
		setDrafts((d) => ({ ...d, [kind]: draft }));
	}
	async function save(input: Input) {
		const row = await store(input);
		setDrafts((drafts) => {
			const next = { ...drafts };
			delete next[kind];
			return next;
		});
		setLast(
			row
				? { row, canUndo: true, message: kinds[kind].success }
				: { message: "Запись уже сохранена. Проверьте журнал." },
		);
	}
	async function undo() {
		if (!last?.canUndo || !last.row || busy) return;
		const { row } = last;
		try {
			await erase(row);
			lastOpened.current = null;
			const restore = !dirty(drafts[row.kind] || blank());
			if (restore) setDrafts((d) => ({ ...d, [row.kind]: fromRow(row) }));
			const message = restore ? "Отменено. Черновик восстановлен" : "Отменено. Новый ввод сохранён";
			setLast({ message });
			if (opened) {
				close();
				tell(message);
			}
		} catch (e) {
			const error = messageOf(e);
			setLast({ ...last, error });
			return error;
		}
	}
	function repeat(row: Entry) {
		const draft = { ...fromRow(row), occurredOn: today };
		close();
		setLast(null);
		setDrafts((d) => ({ ...d, [row.kind]: draft }));
		setKind(row.kind);
		setAll(false);
		setCurrent(0);
		setQuery("");
		scroll.current.ledger = 0;
		setTab("ledger");
		requestAnimationFrame(() => {
			main.current!.scrollTop = 0;
		});
		tell("Черновик на сегодня готов. Проверьте данные перед записью.");
	}
	function corrected(message: string, row: Entry | null) {
		lastOpened.current = row;
		setLast(row ? { message, row } : { message });
		tell(message);
		close();
	}
	function select(k: Kind) {
		setKind(k);
		setAll(false);
		setQuery("");
		setCurrent(0);
		main.current!.scrollTop = 0;
	}
	const entry = opened?.row;
	const ledger = tab === "ledger";
	return (
		<div className="director-workspace studio">
			<aside>
				<div className="brand">
					<img src="/whale.svg" width="34" height="34" alt="" />
					Бухта
				</div>
				<nav aria-label="Основная навигация">
					{(
						[
							["home", "Главная", Gauge],
							["ledger", "Учёт", NotebookPen],
						] as const
					).map(([k, t, I]) => (
						<button
							aria-label={t}
							aria-current={tab === k ? "page" : undefined}
							key={k}
							onClick={() => navigate(k)}
						>
							<I size={19} />
							{t}
							{k === "ledger" && Object.values(drafts).some(dirty) && (
								<i title="Есть черновик" aria-hidden />
							)}
						</button>
					))}
				</nav>
			</aside>
			<main
				className="canvas"
				ref={main}
				onScroll={(e) => {
					const y = e.currentTarget.scrollTop;
					scroll.current[tab] = y;
					setDeep(y > 0 && (y > 250 || y + e.currentTarget.clientHeight >= e.currentTarget.scrollHeight - 2));
				}}
			>
				<div className="frame">
					<header className="top">
						<img className="mobile-mark" src="/whale.svg" width="26" height="26" alt="" />
						<h1>{ledger ? "Учёт" : "Главная"}</h1>
						{ledger && (
							<button
								className="jump"
								onClick={() => (deep ? (main.current!.scrollTop = 0) : toJournal())}
							>
								{deep ? "К форме" : "Журнал"}
								{deep ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
							</button>
						)}
						<div className="account-action">{tools}</div>
					</header>
					{offline && (
						<p className="no-net">
							<WifiOff size={16} />
							Нет сети. Запись временно недоступна.
						</p>
					)}
					<div hidden={ledger}>
						<Home choice={home} setChoice={setHome} {...{ show, journal }} visible={!ledger} />
					</div>
					<div hidden={!ledger}>
						<div className="types" role="group" aria-label="Вид операции">
							{(Object.entries(kinds) as [Kind, (typeof kinds)[Kind]][]).map(
								([k, { label, icon: I }]) => (
									<button
										key={k}
										aria-label={label}
										aria-description={drafts[k] && dirty(drafts[k]) ? "Есть черновик" : undefined}
										aria-pressed={kind === k}
										disabled={busy}
										onClick={() => select(k)}
									>
										<I size={17} />
										{label}
										{drafts[k] && dirty(drafts[k]) && <i aria-hidden title="Черновик" />}
									</button>
								),
							)}
						</div>
						<Ledger
							visible={ledger}
							{...{
								choice,
								change,
								kind,
								drafts,
								update,
								save,
								last,
								show,
								undo,
								all,
								setAll,
								current,
								setCurrent,
								query,
								setQuery,
							}}
							clear={() => setLast(null)}
						/>
					</div>
				</div>
			</main>
			{entry && opened && (
				<EntryDialog
					key={entry.id}
					row={entry}
					repeat={repeat}
					hasDraft={dirty(drafts[entry.kind] || blank())}
					editing={opened.editing}
					close={close}
					onChange={corrected}
					canUndo={!!last?.canUndo && last.row?.id === entry.id}
					undo={undo}
				/>
			)}
			{status && <output className="result">{status}</output>}
		</div>
	);
}
