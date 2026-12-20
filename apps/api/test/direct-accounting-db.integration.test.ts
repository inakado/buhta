import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../src/common/errors/app-error";
import { DirectAccountingService } from "../src/direct-accounting/direct-accounting.service";
import type { Actor } from "../src/policy/actor";
import { prisma } from "../src/prisma/client";
import { deleteAuditLogsForTest } from "./helpers/audit-log-cleanup";

const service = new DirectAccountingService();
const actor: Actor = {
	userId: "direct-accounting-integration-director",
	login: "direct-accounting-integration-director",
	displayName: "Direct Accounting Director",
	role: "director",
	permissions: ["direct_accounting.manage"],
};
const actorEmail = "direct-accounting-integration@internal.buhta.local";
const prefix = "Прямой тест";
const normalizedPrefix = prefix.toLocaleLowerCase("ru-RU");

async function cleanup() {
	await prisma.directAccountingSalary.deleteMany({ where: { employeeName: { startsWith: prefix } } });
	await prisma.directAccountingSale.deleteMany({ where: { productNameNormalized: { startsWith: normalizedPrefix } } });
	await prisma.directAccountingReceipt.deleteMany({ where: { productNameNormalized: { startsWith: normalizedPrefix } } });
	await prisma.directAccountingExpense.deleteMany({ where: { nameNormalized: { startsWith: normalizedPrefix } } });
	await prisma.directAccountingTransfer.deleteMany({ where: { comment: { startsWith: prefix } } });
	const operations = await prisma.operation.findMany({
		where: { actorUserId: actor.userId },
		select: { id: true },
	});
	await deleteAuditLogsForTest({ where: { actorUserId: actor.userId } });
	await prisma.idempotencyRecord.deleteMany({ where: { actorUserId: actor.userId } });
	await prisma.operation.deleteMany({ where: { id: { in: operations.map(({ id }) => id) } } });
	await prisma.user.deleteMany({ where: { id: actor.userId } });
}

describe("DirectAccountingService real Postgres integration", () => {
	beforeEach(async () => {
		await cleanup();
		await prisma.user.upsert({
			where: { email: actorEmail },
			update: { name: actor.displayName, role: actor.role, username: actor.login },
			create: {
				id: actor.userId,
				email: actorEmail,
				username: actor.login,
				name: actor.displayName,
				emailVerified: true,
				role: actor.role,
			},
		});
	});

	afterEach(cleanup);

	it("keeps zero balances only with period activity and preserves a one gram discrepancy", async () => {
		const productName = `${prefix} Дробные кг`;
		const first = "2000-02-01";
		const next = "2000-02-02";
		await service.createReceipt(actor, { productName, receivedOn: first, quantityKg: 0.3 }, "stock-in");
		for (const quantityKg of [0.1, 0.2]) {
			await service.createSale(actor, {
				productName, soldOn: first, quantityKg, unitPriceCents: 12300,
			}, `stock-out-${quantityKg}`);
		}
		const rows = async (day: string) =>
			(await service.getStatistics({ dateFrom: day, dateTo: day })).byProduct
				.filter((row) => row.productName === productName);
		expect(await rows(next)).toEqual([]);
		expect(await rows(first)).toEqual([expect.objectContaining({ quantityKg: 0.3, balanceQuantityKg: 0 })]);
		await service.createSale(actor, {
			productName, soldOn: first, quantityKg: 0.001, unitPriceCents: 12300,
		}, "stock-out-gram");
		expect(await rows(next)).toEqual([expect.objectContaining({ balanceQuantityKg: -0.001 })]);
	});

	it("creates, edits and soft-deletes a sale with before/after audit", async () => {
		const created = await service.createSale(actor, {
			productName: `${prefix} Икра`, soldOn: "2026-09-01", quantityKg: 2.5, unitPriceCents: 100_000,
		}, "direct-accounting-create");
		expect(created.totalCents).toBe(250_000);

		const updated = await service.updateSale(actor, created.id, {
			productName: `${prefix} Икра`, soldOn: "2026-09-02", quantityKg: 1.25, unitPriceCents: 120_000,
		});
		expect(updated.totalCents).toBe(150_000);
		await service.deleteSale(actor, created.id);
		expect(await service.listSales({ date: "2026-09-02" })).toEqual([]);

		const audit = await prisma.auditLog.findMany({
			where: { actorUserId: actor.userId, entityId: created.id },
			orderBy: { createdAt: "asc" },
		});
		expect(audit.map(({ action }) => action)).toEqual([
			"direct_accounting.sale.create",
			"direct_accounting.sale.update",
			"direct_accounting.sale.delete",
		]);
		expect(audit[1]?.details).toMatchObject({
			before: { soldOn: "2026-09-01", totalCents: 250_000 },
			after: { soldOn: "2026-09-02", totalCents: 150_000 },
		});
	});

	it("groups suggestions and statistics by normalized product name", async () => {
		await service.createSale(actor, {
			productName: `${prefix} Кета`, soldOn: "2000-01-07", quantityKg: 1.2, unitPriceCents: 100_000,
		}, "direct-accounting-stats-1");
		await service.createSale(actor, {
			productName: `${prefix.toLocaleLowerCase("ru-RU")}   кета`, soldOn: "2000-01-08", quantityKg: 0.8, unitPriceCents: 150_000,
		}, "direct-accounting-stats-2");

		const stats = await service.getStatistics({ anchorDate: "2000-01-08", detailPeriod: "week" });
		expect(stats.totals.day).toMatchObject({ quantityKg: 0.8, revenueCents: 120_000 });
		expect(stats.totals.week).toMatchObject({ quantityKg: 2, revenueCents: 240_000 });
		expect(stats.selection).toMatchObject({
			dateFrom: "2000-01-02",
			dateTo: "2000-01-08",
			quantityKg: 2,
			revenueCents: 240_000,
		});
		expect(stats.byProduct).toEqual([expect.objectContaining({ quantityKg: 2, revenueCents: 240_000 })]);

		const customStats = await service.getStatistics({ dateFrom: "2000-01-07", dateTo: "2000-01-07" });
		expect(customStats.selection).toMatchObject({ quantityKg: 1.2, revenueCents: 120_000 });
		expect(customStats.byProduct).toEqual([expect.objectContaining({ quantityKg: 1.2, revenueCents: 120_000 })]);
		const allStats = await service.getStatistics({ anchorDate: "2000-01-08", detailPeriod: "all" });
		expect(allStats.filters).toMatchObject({ detailPeriod: "all", dateFrom: "2000-01-07", dateTo: "2000-01-08" });
		expect(allStats.selection).toMatchObject({ quantityKg: 2, revenueCents: 240_000 });
		expect(await service.listSuggestions({ search: prefix })).toHaveLength(1);
	});

	it("records backdated receipts and calculates current and historical balances", async () => {
		const receipt = await service.createReceipt(actor, {
			productName: `${prefix} Кета расчетный счет`,
			receivedOn: "2000-01-01",
			quantityKg: 300,
		}, "direct-accounting-receipt-create");
		await service.createSale(actor, {
			productName: `${prefix.toLocaleLowerCase("ru-RU")}   кета расчетный счет`,
			soldOn: "2000-01-03",
			quantityKg: 155,
			unitPriceCents: 650_000,
		}, "direct-accounting-receipt-sale");

		const stats = await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" });
		expect(stats.selection).toMatchObject({
			quantityKg: 155,
			receivedQuantityKg: 0,
			balanceQuantityKg: 145,
			revenueCents: 100_750_000,
		});
		expect(stats.byProduct).toEqual([
			expect.objectContaining({
				quantityKg: 155,
				receivedQuantityKg: 0,
				balanceQuantityKg: 145,
			}),
		]);
		expect(await service.listEntries({ dateFrom: "2000-01-01", dateTo: "2000-01-03" })).toMatchObject([
			{ kind: "sale", occurredOn: "2000-01-03", quantityKg: 155 },
			{ kind: "receipt", occurredOn: "2000-01-01", quantityKg: 300 },
		]);
		expect(await service.listEntries({ all: true })).toEqual(expect.arrayContaining([
			expect.objectContaining({ kind: "sale", occurredOn: "2000-01-03", quantityKg: 155 }),
			expect.objectContaining({ kind: "receipt", occurredOn: "2000-01-01", quantityKg: 300 }),
		]));
		expect(await service.listSuggestions({ search: `${prefix} Кета` })).toHaveLength(1);

		const updated = await service.updateReceipt(actor, receipt.id, {
			productName: `${prefix} Кета расчетный счет`,
			receivedOn: "1999-12-31",
			quantityKg: 250,
		});
		expect(updated).toMatchObject({ receivedOn: "1999-12-31", quantityKg: 250 });
		expect((await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" })).selection.balanceQuantityKg).toBe(95);

		await service.deleteReceipt(actor, receipt.id);
		expect((await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" })).selection.balanceQuantityKg).toBe(-155);
		const receiptAudit = await prisma.auditLog.findMany({
			where: { actorUserId: actor.userId, entityId: receipt.id },
			orderBy: { createdAt: "asc" },
		});
		expect(receiptAudit.map(({ action }) => action)).toEqual([
			"direct_accounting.receipt.create",
			"direct_accounting.receipt.update",
			"direct_accounting.receipt.delete",
		]);
	});

	it("rejects future dates in Vladivostok business time", async () => {
		await expect(service.createSale(actor, {
			productName: `${prefix} Будущее`, soldOn: "2099-01-01", quantityKg: 1, unitPriceCents: 1,
		}, "direct-accounting-future")).rejects.toBeInstanceOf(AppError);
	});

	it("records expenses without changing revenue or stock balances", async () => {
		await service.createReceipt(actor, {
			productName: `${prefix} Нерка`, receivedOn: "2000-01-01", quantityKg: 10,
		}, "direct-accounting-expense-receipt");
		await service.createSale(actor, {
			productName: `${prefix} Нерка`, soldOn: "2000-01-03", quantityKg: 2, unitPriceCents: 100_000,
		}, "direct-accounting-expense-sale");
		const created = await service.createExpense(actor, {
			name: `${prefix} Доставка`, spentOn: "2000-01-03", amountCents: 25_050,
		}, "direct-accounting-expense-create");

		const stats = await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" });
		expect(stats.selection).toMatchObject({
			expensesCents: 25_050,
			revenueCents: 200_000,
			balanceQuantityKg: 8,
		});
		expect(await service.listEntries({ date: "2000-01-03" })).toEqual(expect.arrayContaining([
			expect.objectContaining({ kind: "expense", id: created.id, name: `${prefix} Доставка`, amountCents: 25_050 }),
		]));
		expect(await service.listSuggestions({ search: prefix, kind: "expense" })).toEqual([`${prefix} Доставка`]);
		expect(await service.listSuggestions({ search: `${prefix} Доставка`, kind: "stock" })).toEqual([]);

		const updated = await service.updateExpense(actor, created.id, {
			name: `${prefix} Доставка`, spentOn: "2000-01-02", amountCents: 30_000,
		});
		expect(updated).toMatchObject({ spentOn: "2000-01-02", amountCents: 30_000 });
		expect((await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" })).selection.expensesCents).toBe(0);

		await service.deleteExpense(actor, created.id);
		const audit = await prisma.auditLog.findMany({
			where: { actorUserId: actor.userId, entityId: created.id },
			orderBy: { createdAt: "asc" },
		});
		expect(audit.map(({ action }) => action)).toEqual([
			"direct_accounting.expense.create",
			"direct_accounting.expense.update",
			"direct_accounting.expense.delete",
		]);
	});

	it("records transfers separately without changing revenue, expenses or stock balances", async () => {
		await service.createReceipt(actor, {
			productName: `${prefix} Нерка`, receivedOn: "2000-01-01", quantityKg: 10,
		}, "direct-accounting-transfer-receipt");
		await service.createSale(actor, {
			productName: `${prefix} Нерка`, soldOn: "2000-01-03", quantityKg: 2, unitPriceCents: 100_000,
		}, "direct-accounting-transfer-sale");
		await service.createExpense(actor, {
			name: `${prefix} Доставка`, spentOn: "2000-01-03", amountCents: 25_000,
		}, "direct-accounting-transfer-expense");
		const created = await service.createTransfer(actor, {
			comment: `${prefix} Ивану на закупку`, transferredOn: "2000-01-03", amountCents: 50_050,
		}, "direct-accounting-transfer-create");

		const stats = await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" });
		expect(stats.selection).toMatchObject({
			transfersCents: 50_050,
			expensesCents: 25_000,
			revenueCents: 200_000,
			balanceQuantityKg: 8,
		});
		expect(await service.listEntries({ date: "2000-01-03" })).toEqual(expect.arrayContaining([
			expect.objectContaining({ kind: "transfer", id: created.id, comment: `${prefix} Ивану на закупку`, amountCents: 50_050 }),
		]));

		const updated = await service.updateTransfer(actor, created.id, {
			comment: `${prefix} Петру`, transferredOn: "2000-01-02", amountCents: 60_000,
		});
		expect(updated).toMatchObject({ comment: `${prefix} Петру`, transferredOn: "2000-01-02", amountCents: 60_000 });
		expect((await service.getStatistics({ dateFrom: "2000-01-03", dateTo: "2000-01-03" })).selection.transfersCents).toBe(0);

		await service.deleteTransfer(actor, created.id);
		const audit = await prisma.auditLog.findMany({
			where: { actorUserId: actor.userId, entityId: created.id },
			orderBy: { createdAt: "asc" },
		});
		expect(audit.map(({ action }) => action)).toEqual([
			"direct_accounting.transfer.create",
			"direct_accounting.transfer.update",
			"direct_accounting.transfer.delete",
		]);
	});

	it("calculates salary from period revenue and keeps the saved snapshot", async () => {
		const sale = await service.createSale(actor, {
			productName: `${prefix} Кета`, soldOn: "2000-01-03", quantityKg: 2, unitPriceCents: 100_000,
		}, "direct-accounting-salary-sale");
		await service.createSale(actor, {
			productName: `${prefix} Нерка`, soldOn: "2000-01-04", quantityKg: 1, unitPriceCents: 50_000,
		}, "direct-accounting-salary-sale-2");

		const created = await service.createSalary(actor, {
			employeeName: `${prefix} Иван Петров`, periodFrom: "2000-01-01", periodTo: "2000-01-04", rateBasisPoints: 500,
		}, "direct-accounting-salary-create");
		expect(created).toMatchObject({ baseRevenueCents: 250_000, amountCents: 12_500 });

		await service.updateSale(actor, sale.id, {
			productName: `${prefix} Кета`, soldOn: "2000-01-03", quantityKg: 3, unitPriceCents: 100_000,
		});
		expect((await service.listEntries({ date: "2000-01-04" })).find(({ kind }) => kind === "salary")).toMatchObject({
			baseRevenueCents: 250_000,
			amountCents: 12_500,
		});

		const updated = await service.updateSalary(actor, created.id, {
			employeeName: `${prefix} Иван Петров`, periodFrom: "2000-01-01", periodTo: "2000-01-04", rateBasisPoints: 400,
		});
		expect(updated).toMatchObject({ baseRevenueCents: 350_000, amountCents: 14_000 });
		const stats = await service.getStatistics({ dateFrom: "2000-01-04", dateTo: "2000-01-04" });
		expect(stats.selection).toMatchObject({ salariesCents: 14_000, revenueCents: 50_000 });

		await service.deleteSalary(actor, created.id);
		expect((await service.getStatistics({ dateFrom: "2000-01-04", dateTo: "2000-01-04" })).selection.salariesCents).toBe(0);
		const audit = await prisma.auditLog.findMany({
			where: { actorUserId: actor.userId, entityId: created.id },
			orderBy: { createdAt: "asc" },
		});
		expect(audit.map(({ action }) => action)).toEqual([
			"direct_accounting.salary.create",
			"direct_accounting.salary.update",
			"direct_accounting.salary.delete",
		]);
	});

	it("rejects salary periods without sales", async () => {
		await expect(service.createSalary(actor, {
			employeeName: `${prefix} Без продаж`, periodFrom: "2000-02-01", periodTo: "2000-02-02", rateBasisPoints: 500,
		}, "direct-accounting-salary-empty")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
	});
});
