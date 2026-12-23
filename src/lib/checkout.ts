import "server-only";
import type { Viewer } from "./auth";
import { one, sql, transaction } from "./db";
import {
  CheckoutError,
  checkoutReason,
  checkoutSearchPattern,
  mergeCheckoutLines,
  usedQuantity,
  validateReturnQuantity,
  type CheckoutKind,
} from "./checkout-rules";
import { barcodeVariants } from "./scan";
import { integer, oneOf, text, ValidationError } from "./validate";

type Body = Record<string, unknown>;
type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export type CheckoutLineRow = {
  item_id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity_out: number;
  quantity_returned: number;
  quantity_used: number;
};

export type CheckoutSessionRow = {
  id: number;
  kind: CheckoutKind;
  status: "open" | "closed";
  reason: string;
  reference: string;
  customer_id: number | null;
  customer_name: string | null;
  device_id: number | null;
  asset_tag: string | null;
  hostname: string | null;
  loaner_device_id: number | null;
  loaner_asset_tag: string | null;
  loaner_label: string | null;
  due_date: string | null;
  loaner_returned: boolean;
  checked_out_by_name: string;
  checked_out_at: string;
  checked_in_by_name: string;
  checked_in_at: string | null;
  item_count: number;
  quantity_out: number;
  quantity_returned: number;
  quantity_used: number;
};

const SESSION_SELECT = `
  select s.id, s.kind, s.status, s.reason, s.reference, s.customer_id, c.name as customer_name,
         s.device_id, d.asset_tag, nullif(trim(d.hostname), '') as hostname,
         s.loaner_device_id, ld.asset_tag as loaner_asset_tag,
         nullif(trim(ld.hostname), '') as loaner_label,
         s.due_date::text, s.loaner_returned,
         s.checked_out_by_name, s.checked_out_at::text,
         s.checked_in_by_name, s.checked_in_at::text,
         count(l.id)::int as item_count,
         coalesce(sum(l.quantity_out), 0)::int as quantity_out,
         coalesce(sum(l.quantity_returned), 0)::int as quantity_returned,
         coalesce(sum(l.quantity_out - l.quantity_returned), 0)::int as quantity_used
  from checkout_sessions s
  left join customers c on c.id = s.customer_id
  left join devices d on d.id = s.device_id
  left join devices ld on ld.id = s.loaner_device_id
  left join checkout_lines l on l.session_id = s.id
`;

export async function listCheckoutSessions(
  status?: "open" | "closed",
  customerId?: number,
): Promise<CheckoutSessionRow[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (status) {
    params.push(status);
    clauses.push(`s.status = $${params.length}`);
  }
  if (customerId) {
    params.push(customerId);
    clauses.push(`s.customer_id = $${params.length}`);
  }
  const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : "";
  return sql<CheckoutSessionRow>(
    `${SESSION_SELECT} ${where} group by s.id, c.name, d.asset_tag, d.hostname, ld.asset_tag, ld.hostname order by s.checked_out_at desc, s.id desc`,
    params,
  );
}

export async function getCheckoutSession(id: number): Promise<(CheckoutSessionRow & { lines: CheckoutLineRow[] }) | null> {
  const session = await one<CheckoutSessionRow>(
    `${SESSION_SELECT} where s.id = $1 group by s.id, c.name, d.asset_tag, d.hostname, ld.asset_tag, ld.hostname`,
    [id],
  );
  if (!session) return null;
  const lines = await sql<CheckoutLineRow>(
    `select l.item_id, i.sku, i.name, i.barcode, l.quantity_out, l.quantity_returned,
            (l.quantity_out - l.quantity_returned) as quantity_used
     from checkout_lines l join items i on i.id = l.item_id
     where l.session_id = $1 order by i.name`,
    [id],
  );
  return { ...session, lines };
}

export async function listCheckoutLines(sessionIds: number[]): Promise<(CheckoutLineRow & { session_id: number })[]> {
  if (sessionIds.length === 0) return [];
  return sql<CheckoutLineRow & { session_id: number }>(
    `select l.session_id, l.item_id, i.sku, i.name, i.barcode, l.quantity_out, l.quantity_returned,
            (l.quantity_out - l.quantity_returned) as quantity_used
     from checkout_lines l join items i on i.id = l.item_id
     where l.session_id = any($1::int[])
     order by i.name`,
    [sessionIds],
  );
}

export type CheckoutLookupItem = {
  id: number;
  sku: string;
  name: string;
  quantity: number;
  barcode: string | null;
};

export async function lookupCheckoutItem(code: string) {
  const trimmed = code.trim().slice(0, 200);
  if (!trimmed) return null;
  return one<CheckoutLookupItem>(
    `select id, sku, name, quantity, barcode from items
     where not archived and (lower(barcode) = any($2::text[]) or lower(sku) = lower($1))
     order by id limit 1`,
    [trimmed, barcodeVariants(trimmed.toLowerCase())],
  );
}

/** Name, SKU, or barcode contains the typed text. Exact barcode and SKU stay on lookupCheckoutItem. */
export async function searchCheckoutItems(query: string): Promise<CheckoutLookupItem[]> {
  const trimmed = query.trim().slice(0, 200);
  if (trimmed.length < 2) return [];
  return sql<CheckoutLookupItem>(
    `select id, sku, name, quantity, barcode from items
     where not archived and (
       lower(name) like $1 escape '\\'
       or lower(sku) like $1 escape '\\'
       or lower(coalesce(barcode, '')) like $1 escape '\\'
     )
     order by case when lower(name) = lower($2) then 0 when lower(sku) = lower($2) then 1 else 2 end, name
     limit 8`,
    [checkoutSearchPattern(trimmed), trimmed],
  );
}

async function optionalRef(table: "customers" | "devices", id: number | null) {
  if (id === null) return null;
  if (!(await one(`select 1 from ${table} where id = $1`, [id]))) throw new ValidationError(`Unknown ${table} entry`);
  return id;
}

async function applyMovement(
  q: Query,
  itemId: number,
  type: "in" | "out",
  quantity: number,
  reason: string,
  reference: string,
  customerId: number | null,
  deviceId: number | null,
  sessionId: number,
  viewer: Viewer,
) {
  const [item] = await q<{ quantity: number; sku: string; name: string }>(
    "select quantity, sku, name from items where id = $1 and not archived for update",
    [itemId],
  );
  if (!item) throw new ValidationError("Item not found");
  const change = type === "in" ? quantity : -quantity;
  const after = item.quantity + change;
  if (after < 0) throw new ValidationError(`${item.name} only has ${item.quantity} on hand`);
  await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, after]);
  await q(
    `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, reference,
                                  customer_id, device_id, checkout_session_id, user_sub, user_name)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [itemId, type, change, after, reason, reference, customerId, deviceId, sessionId, viewer.sub, viewer.name],
  );
  if (deviceId) {
    await q(
      `insert into device_events (device_id, event_type, note, user_sub, user_name)
       values ($1, 'part_used', $2, $3, $4)`,
      [
        deviceId,
        `${quantity} × ${item.name} (${item.sku}) ${type === "in" ? "returned to stock from" : "checked out for"} this device`,
        viewer.sub,
        viewer.name,
      ],
    );
  }
}

export async function processCheckout(body: Body, viewer: Viewer) {
  const kind = oneOf(body, "kind", ["onsite", "other", "loan"] as const, "Checkout type");
  const reason = text(body, "reason", { max: 500, label: "Reason" });
  const reference = text(body, "reference", { max: 100, label: "Ticket or PO" });
  const customerId = await optionalRef("customers", integer(body, "customer_id", { min: 1 }));
  const deviceId = await optionalRef("devices", integer(body, "device_id", { min: 1 }));
  const loanerDeviceId = kind === "loan" ? await optionalRef("devices", integer(body, "loaner_device_id", { min: 1 })) : null;
  const rawDueDate = kind === "loan" ? text(body, "due_date", { max: 20, label: "Expected return date" }) : "";
  if (rawDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDueDate)) {
    throw new ValidationError("Expected return date must be YYYY-MM-DD.");
  }
  const dueDate = rawDueDate || null;
  if (kind === "other" && reason === "") throw new ValidationError("Other checkouts need a reason.");
  if (kind === "loan" && !customerId) throw new ValidationError("Customer loans need a customer.");
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  let lines;
  try {
    lines = mergeCheckoutLines(
      rawLines.map((line) => {
        const row = line as Record<string, unknown>;
        return {
          item_id: integer(row, "item_id", { required: true, min: 1, label: "Item" })!,
          quantity: integer(row, "quantity", { required: true, min: 1, label: "Quantity" })!,
        };
      }),
      { allowEmpty: loanerDeviceId !== null || (kind === "onsite" && deviceId !== null) },
    );
  } catch (error) {
    throw error instanceof CheckoutError ? new ValidationError(error.message) : error;
  }
  const customerName = customerId
    ? (await one<{ name: string }>("select name from customers where id = $1", [customerId]))?.name
    : null;
  const movementReason = checkoutReason(kind, reason, customerName);

  return transaction(async (q) => {
    let loanerTag: string | null = null;
    if (loanerDeviceId) {
      const [loaner] = await q<{ id: number; asset_tag: string; status: string }>(
        "select id, asset_tag, status from devices where id = $1 for update",
        [loanerDeviceId],
      );
      if (!loaner) throw new ValidationError("Loaner device not found.");
      if (loaner.status !== "in_stock") {
        throw new ValidationError(`Device ${loaner.asset_tag} is not In stock (currently ${loaner.status.replace("_", " ")}).`);
      }
      loanerTag = loaner.asset_tag;
    }

    const [session] = await q<{ id: number }>(
      `insert into checkout_sessions
         (kind, reason, reference, customer_id, device_id, loaner_device_id, due_date, checked_out_by_sub, checked_out_by_name)
       values ($1, $2, $3, $4, $5, $6, $7::date, $8, $9) returning id`,
      [
        kind,
        kind === "other" ? reason : movementReason,
        reference,
        customerId,
        deviceId,
        loanerDeviceId,
        dueDate,
        viewer.sub,
        viewer.name,
      ],
    );

    if (loanerDeviceId) {
      await q(
        "update devices set status = 'loaned', customer_id = $2, updated_at = now() where id = $1",
        [loanerDeviceId, customerId],
      );
      await q(
        `insert into device_events (device_id, event_type, note, user_sub, user_name)
         values ($1, 'status', $2, $3, $4)`,
        [
          loanerDeviceId,
          `Loaned to ${customerName ?? "customer"}${dueDate ? ` (due ${dueDate})` : ""} · Checkout #${session.id}`,
          viewer.sub,
          viewer.name,
        ],
      );
    }

    for (const line of lines) {
      await applyMovement(
        q, line.item_id, "out", line.quantity, movementReason, reference, customerId, deviceId, session.id, viewer,
      );
      await q(
        "insert into checkout_lines (session_id, item_id, quantity_out) values ($1, $2, $3)",
        [session.id, line.item_id, line.quantity],
      );
    }
    return { id: session.id, loaner_asset_tag: loanerTag };
  });
}

export async function completeCheckin(sessionId: number, body: Body, viewer: Viewer) {
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  const returnLoaner = body.return_loaner !== false;
  const returns = new Map<number, number>();
  for (const line of rawLines) {
    const row = line as Record<string, unknown>;
    const itemId = integer(row, "item_id", { required: true, min: 1, label: "Item" })!;
    const quantity = integer(row, "quantity_returned", { required: true, min: 0, label: "Returned quantity" })!;
    returns.set(itemId, quantity);
  }

  return transaction(async (q) => {
    const [session] = await q<{
      id: number;
      status: string;
      reason: string;
      reference: string;
      customer_id: number | null;
      device_id: number | null;
      loaner_device_id: number | null;
    }>(
      "select id, status, reason, reference, customer_id, device_id, loaner_device_id from checkout_sessions where id = $1 for update",
      [sessionId],
    );
    if (!session) throw new ValidationError("Checkout session not found");
    if (session.status !== "open") throw new ValidationError("This checkout is already closed.");
    const lines = await q<{ item_id: number; quantity_out: number }>(
      "select item_id, quantity_out from checkout_lines where session_id = $1 for update",
      [sessionId],
    );
    const known = new Set(lines.map((line) => line.item_id));
    for (const itemId of returns.keys()) {
      if (!known.has(itemId)) throw new ValidationError("That item is not on this checkout.");
    }
    const summary = [];
    for (const line of lines) {
      const quantityReturned = returns.get(line.item_id) ?? 0;
      try {
        validateReturnQuantity(line.quantity_out, quantityReturned);
      } catch (error) {
        throw error instanceof CheckoutError ? new ValidationError(error.message) : error;
      }
      if (quantityReturned > 0) {
        await applyMovement(
          q, line.item_id, "in", quantityReturned, `Returned from checkout #${sessionId}`, session.reference,
          session.customer_id, session.device_id, sessionId, viewer,
        );
      }
      await q(
        "update checkout_lines set quantity_returned = $3 where session_id = $1 and item_id = $2",
        [sessionId, line.item_id, quantityReturned],
      );
      summary.push({
        item_id: line.item_id,
        quantity_out: line.quantity_out,
        quantity_returned: quantityReturned,
        quantity_used: usedQuantity(line.quantity_out, quantityReturned),
      });
    }
    const loanerReturned = Boolean(session.loaner_device_id && returnLoaner);
    if (loanerReturned && session.loaner_device_id) {
      await q(
        "update devices set status = 'in_stock', customer_id = null, updated_at = now() where id = $1",
        [session.loaner_device_id],
      );
      await q(
        `insert into device_events (device_id, event_type, note, user_sub, user_name)
         values ($1, 'status', $2, $3, $4)`,
        [session.loaner_device_id, `Loaner returned to stock · Checkout #${sessionId}`, viewer.sub, viewer.name],
      );
    }
    await q(
      `update checkout_sessions
       set status = 'closed', loaner_returned = $4, checked_in_by_sub = $2, checked_in_by_name = $3, checked_in_at = now()
       where id = $1`,
      [sessionId, viewer.sub, viewer.name, loanerReturned],
    );
    return { id: sessionId, loaner_returned: loanerReturned, lines: summary };
  });
}
