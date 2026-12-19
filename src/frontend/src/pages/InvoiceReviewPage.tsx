import { type Id, type Invoice, InvoiceStatus, type LineItem } from "@/backend";
import { PageContainer, SurfaceCard } from "@/components/PageContainer";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useApproveInvoice,
  useInvoice,
  useUpdateInvoice,
} from "@/hooks/useQueries";
import { formatInvoiceDate, isValidIsoDate } from "@/lib/dates";
import { centsToInput, formatCents, parseCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useParams } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/** Editable draft of one line item; amounts stay as typed strings. */
interface ItemDraft {
  key: string;
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

interface Draft {
  vendor: string;
  invoiceDate: string;
  tax: string;
  total: string;
  items: ItemDraft[];
}

let itemSeq = 0;
function nextKey(): string {
  itemSeq += 1;
  return `item-${itemSeq}`;
}

function toItemDraft(item: LineItem): ItemDraft {
  return {
    key: nextKey(),
    description: item.description,
    quantity: item.quantity.toString(),
    unitPrice: centsToInput(item.unitPrice),
    amount: centsToInput(item.amount),
  };
}

function toDraft(invoice: Invoice): Draft {
  return {
    vendor: invoice.vendor,
    invoiceDate: invoice.invoiceDate,
    tax: centsToInput(invoice.tax),
    total: centsToInput(invoice.total),
    items: invoice.items.map(toItemDraft),
  };
}

function parseQuantity(value: string): bigint | null {
  const cleaned = value.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  return BigInt(cleaned);
}

/** Sum of line-item amounts, or null when any amount is unparseable. */
function itemsSubtotal(items: ItemDraft[]): bigint | null {
  let sum = 0n;
  for (const item of items) {
    const amount = parseCents(item.amount);
    if (amount === null) return null;
    sum += amount;
  }
  return sum;
}

function FieldError({ children }: { children: string }) {
  return (
    <p
      data-ocid="review.field_error"
      className="mt-1.5 text-xs font-medium text-destructive"
    >
      {children}
    </p>
  );
}

function BackLink() {
  return (
    <Link
      to="/"
      data-ocid="review.back_link"
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to invoices
    </Link>
  );
}

function NotFoundState({ message }: { message: string }) {
  return (
    <PageContainer>
      <div className="mb-6">
        <BackLink />
      </div>
      <SurfaceCard className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-subtle">
          <Trash2 className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h1
            data-ocid="review.not_found_state"
            className="font-display text-xl font-semibold text-foreground"
          >
            Invoice not found
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
        </div>
        <Button
          asChild
          variant="default"
          className="press rounded-full bg-primary-gradient text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
        >
          <Link to="/" data-ocid="review.not_found_link">
            Back to invoices
          </Link>
        </Button>
      </SurfaceCard>
    </PageContainer>
  );
}

function SignInState() {
  return (
    <PageContainer>
      <div className="mb-6">
        <BackLink />
      </div>
      <SurfaceCard className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <h1
          data-ocid="review.sign_in_state"
          className="font-display text-xl font-semibold text-foreground"
        >
          Please sign in
        </h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Sign in with Internet Identity to review and approve your invoices.
        </p>
      </SurfaceCard>
    </PageContainer>
  );
}

function LoadingState() {
  return (
    <PageContainer>
      <div className="mb-6">
        <BackLink />
      </div>
      <div
        data-ocid="review.loading_state"
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <SurfaceCard className="space-y-4 p-6">
          <div className="h-6 w-40 animate-pulse rounded-full bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-muted" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-muted" />
        </SurfaceCard>
        <SurfaceCard className="space-y-3 p-6">
          <div className="h-5 w-28 animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" />
        </SurfaceCard>
      </div>
    </PageContainer>
  );
}

export default function InvoiceReviewPage() {
  const params = useParams({ strict: false });
  const rawId = (params as { id?: string }).id;
  const id: Id | undefined =
    rawId !== undefined && /^\d+$/.test(rawId) ? BigInt(rawId) : undefined;

  const invoiceQuery = useInvoice(id);
  const updateInvoice = useUpdateInvoice();
  const approveInvoice = useApproveInvoice();

  const invoice = invoiceQuery.data;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // One-time initialization of the editable draft from the loaded invoice.
  useEffect(() => {
    if (invoice) setDraft(toDraft(invoice));
  }, [invoice]);

  const subtotal = useMemo(
    () => (draft ? itemsSubtotal(draft.items) : null),
    [draft],
  );
  const taxCents = draft ? parseCents(draft.tax) : null;
  const totalCents = draft ? parseCents(draft.total) : null;

  const dateValid = draft ? isValidIsoDate(draft.invoiceDate) : false;
  const taxValid = taxCents !== null;
  const totalValid = totalCents !== null;
  const itemsValid = draft?.items.every(
    (item) =>
      parseCents(item.amount) !== null &&
      parseCents(item.unitPrice) !== null &&
      parseQuantity(item.quantity) !== null,
  );

  const checkPassed =
    subtotal !== null &&
    taxCents !== null &&
    totalCents !== null &&
    subtotal + taxCents === totalCents;

  const canSave =
    draft !== null &&
    dateValid &&
    taxValid &&
    totalValid &&
    itemsValid &&
    !updateInvoice.isPending;

  if (invoiceQuery.isLoading) return <LoadingState />;

  if (invoiceQuery.isError) {
    const message = invoiceQuery.error.message;
    if (message.includes("sign in")) return <SignInState />;
    return <NotFoundState message={message} />;
  }

  if (!invoice || !draft) return <LoadingState />;

  const currentInvoice = invoice;
  const approved = currentInvoice.approved;
  const status: InvoiceStatus = approved
    ? InvoiceStatus.approved
    : currentInvoice.needsReview
      ? InvoiceStatus.needsReview
      : InvoiceStatus.ready;

  function patchDraft(patch: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setSavedNotice(false);
  }

  function patchItem(key: string, patch: Partial<ItemDraft>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.key === key ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
    setSavedNotice(false);
  }

  function addItem() {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: [
              ...current.items,
              {
                key: nextKey(),
                description: "",
                quantity: "1",
                unitPrice: "0.00",
                amount: "0.00",
              },
            ],
          }
        : current,
    );
    setSavedNotice(false);
  }

  function removeItem(key: string) {
    setDraft((current) =>
      current
        ? { ...current, items: current.items.filter((i) => i.key !== key) }
        : current,
    );
    setSavedNotice(false);
  }

  function handleSave() {
    if (!draft || !canSave) return;
    const items: LineItem[] = draft.items.map((item) => ({
      description: item.description.trim(),
      quantity: parseQuantity(item.quantity) ?? 0n,
      unitPrice: parseCents(item.unitPrice) ?? 0n,
      amount: parseCents(item.amount) ?? 0n,
    }));
    updateInvoice.mutate(
      {
        id: currentInvoice.id,
        vendor: draft.vendor.trim(),
        invoiceDate: draft.invoiceDate,
        items,
        tax: taxCents ?? 0n,
        total: totalCents ?? 0n,
      },
      { onSuccess: () => setSavedNotice(true) },
    );
  }

  function handleApprove() {
    approveInvoice.mutate(currentInvoice.id);
  }

  const approveError = approveInvoice.isError
    ? approveInvoice.error.message
    : null;
  const saveError = updateInvoice.isError ? updateInvoice.error.message : null;

  return (
    <PageContainer>
      <div className="mb-6 animate-fade-rise">
        <BackLink />
      </div>

      <header className="mb-6 flex animate-fade-rise flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Review invoice
          </h1>
          <p
            data-ocid="review.vendor_subtitle"
            className="mt-1.5 truncate text-sm text-muted-foreground"
          >
            {currentInvoice.vendor || "Untitled vendor"}
            {currentInvoice.invoiceDate && (
              <span className="text-muted-foreground/70">
                {" · "}
                {formatInvoiceDate(currentInvoice.invoiceDate)}
              </span>
            )}
          </p>
        </div>
        <StatusBadge status={status} />
      </header>

      <div
        data-ocid="review.banner"
        className={cn(
          "mb-6 flex animate-fade-rise items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-subtle transition-smooth",
          approved
            ? "border-success/40 bg-success/10 text-success"
            : currentInvoice.needsReview
              ? "border-warning/40 bg-warning/10 text-warning-foreground"
              : "border-success/40 bg-success/10 text-success",
        )}
      >
        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-current/15">
          <Check className="size-3.5" aria-hidden="true" />
        </span>
        <p className="font-medium">
          {approved
            ? "This invoice is approved."
            : currentInvoice.needsReview
              ? "Numbers do not add up — check the fields below."
              : "Totals check passed."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Left: editable fields */}
        <SurfaceCard className="p-6 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label
                htmlFor="vendor"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Vendor
              </Label>
              <Input
                id="vendor"
                data-ocid="review.vendor_input"
                value={draft.vendor}
                onChange={(e) => patchDraft({ vendor: e.target.value })}
                className="mt-1.5 rounded-xl transition-smooth"
                placeholder="Vendor name"
              />
            </div>

            <div>
              <Label
                htmlFor="invoiceDate"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Date
              </Label>
              <Input
                id="invoiceDate"
                data-ocid="review.date_input"
                value={draft.invoiceDate}
                onChange={(e) => patchDraft({ invoiceDate: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                placeholder="YYYY-MM-DD"
                aria-invalid={!dateValid}
              />
              {!dateValid && (
                <FieldError>Enter a valid date (YYYY-MM-DD).</FieldError>
              )}
            </div>

            <div>
              <Label
                htmlFor="tax"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Tax
              </Label>
              <Input
                id="tax"
                data-ocid="review.tax_input"
                value={draft.tax}
                onChange={(e) => patchDraft({ tax: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!taxValid}
              />
              {!taxValid && <FieldError>Enter a valid tax amount.</FieldError>}
            </div>

            <div>
              <Label
                htmlFor="total"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Total
              </Label>
              <Input
                id="total"
                data-ocid="review.total_input"
                value={draft.total}
                onChange={(e) => patchDraft({ total: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!totalValid}
              />
              {!totalValid && (
                <FieldError>Enter a valid total amount.</FieldError>
              )}
            </div>
          </div>

          {/* Line items editor */}
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-foreground">
                Line items
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-ocid="review.add_item_button"
                onClick={addItem}
                className="press rounded-full border-border bg-card text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add row
              </Button>
            </div>

            <div className="space-y-3">
              {draft.items.length === 0 && (
                <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No line items yet. Add a row to start.
                </p>
              )}
              {draft.items.map((item, index) => {
                const amountOk = parseCents(item.amount) !== null;
                const unitOk = parseCents(item.unitPrice) !== null;
                const qtyOk = parseQuantity(item.quantity) !== null;
                return (
                  <div
                    key={item.key}
                    data-ocid={`review.item.${index + 1}`}
                    style={{ animationDelay: `${index * 50}ms` }}
                    className="animate-bubble-pop rounded-2xl border border-border bg-muted/40 p-3.5 transition-smooth hover:border-primary/20 hover:bg-muted/60"
                  >
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-12">
                      <div className="col-span-2 sm:col-span-5">
                        <Label
                          htmlFor={`desc-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Description
                        </Label>
                        <Input
                          id={`desc-${item.key}`}
                          data-ocid={`review.item_description_input.${index + 1}`}
                          value={item.description}
                          onChange={(e) =>
                            patchItem(item.key, { description: e.target.value })
                          }
                          className="mt-1 rounded-xl bg-card transition-smooth"
                          placeholder="Item description"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`qty-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Quantity
                        </Label>
                        <Input
                          id={`qty-${item.key}`}
                          data-ocid={`review.item_quantity_input.${index + 1}`}
                          value={item.quantity}
                          onChange={(e) =>
                            patchItem(item.key, { quantity: e.target.value })
                          }
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          inputMode="numeric"
                          aria-invalid={!qtyOk}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`unit-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Unit price
                        </Label>
                        <Input
                          id={`unit-${item.key}`}
                          data-ocid={`review.item_unit_price_input.${index + 1}`}
                          value={item.unitPrice}
                          onChange={(e) =>
                            patchItem(item.key, { unitPrice: e.target.value })
                          }
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          inputMode="decimal"
                          aria-invalid={!unitOk}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`amt-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Amount
                        </Label>
                        <Input
                          id={`amt-${item.key}`}
                          data-ocid={`review.item_amount_input.${index + 1}`}
                          value={item.amount}
                          onChange={(e) =>
                            patchItem(item.key, { amount: e.target.value })
                          }
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          inputMode="decimal"
                          aria-invalid={!amountOk}
                        />
                      </div>
                      <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          data-ocid={`review.remove_item_button.${index + 1}`}
                          onClick={() => removeItem(item.key)}
                          aria-label={`Remove line item ${index + 1}`}
                          className="press rounded-full text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                    {(!amountOk || !unitOk || !qtyOk) && (
                      <FieldError>
                        Enter a valid quantity and amounts for this row.
                      </FieldError>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="mt-8 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-sm">
              {saveError && (
                <p
                  data-ocid="review.save_error"
                  className="font-medium text-destructive"
                >
                  {saveError}
                </p>
              )}
              {!saveError && savedNotice && (
                <p
                  data-ocid="review.saved_confirmation"
                  className="font-medium text-success"
                >
                  Corrections saved.
                </p>
              )}
              {approveError && (
                <p
                  data-ocid="review.approve_error"
                  className="font-medium text-destructive"
                >
                  {approveError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                data-ocid="review.save_button"
                onClick={handleSave}
                disabled={!canSave}
                className="press rounded-full border border-border bg-card text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift"
              >
                {updateInvoice.isPending ? "Saving…" : "Save corrections"}
              </Button>
              <Button
                type="button"
                data-ocid="review.approve_button"
                onClick={handleApprove}
                disabled={approved || approveInvoice.isPending}
                className="press rounded-full bg-primary-gradient text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
              >
                {approved
                  ? "Approved"
                  : approveInvoice.isPending
                    ? "Approving…"
                    : "Approve invoice"}
              </Button>
            </div>
          </div>
        </SurfaceCard>

        {/* Right: read-only summary */}
        <SurfaceCard className="h-fit p-6 shadow-glow lg:sticky lg:top-6">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Summary
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Items subtotal</dt>
              <dd
                data-ocid="review.summary_subtotal"
                className="amount font-medium text-foreground"
              >
                {subtotal !== null ? formatCents(subtotal) : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Tax</dt>
              <dd
                data-ocid="review.summary_tax"
                className="amount font-medium text-foreground"
              >
                {taxCents !== null ? formatCents(taxCents) : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="font-medium text-foreground">Total</dt>
              <dd
                data-ocid="review.summary_total"
                className="amount text-base font-semibold text-foreground"
              >
                {totalCents !== null ? formatCents(totalCents) : "—"}
              </dd>
            </div>
          </dl>

          <div
            data-ocid="review.summary_check"
            className={cn(
              "mt-5 rounded-2xl border px-3.5 py-3 text-sm font-medium transition-smooth",
              checkPassed
                ? "border-success/40 bg-success/10 text-success"
                : "border-warning/40 bg-warning/10 text-warning-foreground",
            )}
          >
            {checkPassed
              ? "Totals check passed."
              : "Numbers do not add up — check the fields below."}
          </div>
        </SurfaceCard>
      </div>
    </PageContainer>
  );
}
