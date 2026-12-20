import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DirectAccountingEntriesQuery } from "@buhta/shared";
import * as api from "../../../lib/api-client";
import { dayKey, period, type Input, type Entry, type Kind, type Choice } from "./model";

export async function storeEntry(input: Input, id?: string, key?: string): Promise<Entry> {
	if ("soldOn" in input) {
		const { sale } = id
			? await api.updateDirectAccountingSale(id, input)
			: await api.createDirectAccountingSale(input, key);
		return { ...sale, kind: "sale", occurredOn: sale.soldOn };
	}
	if ("receivedOn" in input) {
		const { receipt } = id
			? await api.updateDirectAccountingReceipt(id, input)
			: await api.createDirectAccountingReceipt(input, key);
		return { ...receipt, kind: "receipt", occurredOn: receipt.receivedOn };
	}
	if ("spentOn" in input) {
		const { expense } = id
			? await api.updateDirectAccountingExpense(id, input)
			: await api.createDirectAccountingExpense(input, key);
		return { ...expense, kind: "expense", occurredOn: expense.spentOn };
	}
	const { transfer } = id
		? await api.updateDirectAccountingTransfer(id, input)
		: await api.createDirectAccountingTransfer(input, key);
	return { ...transfer, kind: "transfer", occurredOn: transfer.transferredOn };
}

const remove: Record<Kind, (id: string) => Promise<void>> = {
	sale: api.deleteDirectAccountingSale,
	receipt: api.deleteDirectAccountingReceipt,
	expense: api.deleteDirectAccountingExpense,
	transfer: api.deleteDirectAccountingTransfer,
};
export function useDirectorAccounting(userId: string, online: boolean) {
	const [today, setToday] = useState(() => dayKey());
	useEffect(() => {
		const refresh = () => setToday(dayKey());
		const timer = window.setInterval(refresh, 30000);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);
	const client = useQueryClient();
	const lock = useRef(false);
	const requestKeys = useRef(new Map<string, string>());
	const mutation = useMutation({
		mutationFn: (send: () => Promise<Entry>) => send(),
		retry: false,
		networkMode: "always",
		onSettled: () => client.invalidateQueries({ queryKey: ["direct-accounting"] }),
	});
	async function run(send: () => Promise<Entry>) {
		if (lock.current) throw new Error("Дождитесь окончания операции.");
		if (!online || !navigator.onLine) throw new Error("Нет соединения с сервером.");
		lock.current = true;
		try {
			return await mutation.mutateAsync(send);
		} finally {
			lock.current = false;
		}
	}
	async function save(input: Input, id?: string) {
		if (id) return run(() => storeEntry(input, id));
		// При потере ответа тот же запрос с тем же ключом не создаёт вторую запись.
		const signature = JSON.stringify(input);
		const previousKey = requestKeys.current.get(signature);
		const key = previousKey ?? api.createIdempotencyKey();
		requestKeys.current.set(signature, key);
		try {
			const saved = await run(() => storeEntry(input, undefined, key));
			requestKeys.current.delete(signature);
			return saved;
		} catch (error) {
			// Сервер принял первую отправку, но её ответ потерялся. Не предлагаем третий повтор.
			if (previousKey && error instanceof api.ApiClientError && error.status === 409) {
				requestKeys.current.delete(signature);
				return null;
			}
			throw error;
		}
	}
	async function erase(row: Entry) {
		await run(async () => {
			await remove[row.kind](row.id);
			return row;
		});
	}
	return { today, userId, busy: mutation.isPending, offline: !online, save, erase };
}
export const AccountingContext = createContext<ReturnType<typeof useDirectorAccounting> | null>(null);
export function useAccounting() {
	const state = useContext(AccountingContext);
	if (!state) throw new Error("Не задан контекст учёта");
	return state;
}
export function useEntries(choice: Choice, enabled: boolean) {
	const { today, userId } = useAccounting();
	const query: DirectAccountingEntriesQuery = choice.detailPeriod === "all" ? { all: true } : period(choice, today);
	return useQuery({
		queryKey: ["direct-accounting", userId, "entries", query],
		queryFn: async () =>
			(await api.listDirectAccountingEntries(query)).entries.filter((e): e is Entry => e.kind !== "salary"),
		enabled,
	});
}
export function RequestState({ error, retry }: { error: boolean; retry: () => void }) {
	return (
		<div className="empty" role={error ? "alert" : "status"}>
			{error ? (
				<>
					<span>Не удалось загрузить данные.</span>
					<button type="button" className="text-action" onClick={retry}>
						Повторить
					</button>
				</>
			) : (
				"Загрузка…"
			)}
		</div>
	);
}
