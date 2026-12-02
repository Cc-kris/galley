import { PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { SettingsPanelHeader } from "@/components/screens/settings/settings-ui";
import { useCopy } from "@/lib/i18n";
import {
  modelPriceClient,
  priceDraftError,
  type ModelPrice,
  type ModelPriceClient,
} from "@/lib/model-prices";

type Draft = {
  originalPattern: string | null;
  pattern: string;
  input: string;
  output: string;
  cached: string;
};

const emptyDraft: Draft = {
  originalPattern: null,
  pattern: "",
  input: "",
  output: "",
  cached: "",
};

export function SettingsPrices({
  client = modelPriceClient,
}: {
  client?: ModelPriceClient;
}) {
  const copy = useCopy().settings.prices;
  const [prices, setPrices] = useState<ModelPrice[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ModelPrice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void client
      .list()
      .then((rows) => {
        if (active) setPrices(rows);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client]);

  const save = async () => {
    if (!draft) return;
    const invalid = priceDraftError(
      draft.pattern,
      draft.input,
      draft.output,
      draft.cached,
    );
    if (invalid) {
      setError(
        invalid === "pattern" ? copy.invalidPattern : copy.invalidNumber,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await client.save({
        pattern: draft.pattern,
        inputPerMtok: Number(draft.input),
        outputPerMtok: Number(draft.output),
        cachedInputPerMtok: draft.cached.trim() ? Number(draft.cached) : null,
        currency: "USD",
      });
      setPrices((current) => [
        ...current.filter(
          (price) =>
            price.pattern !== saved.pattern &&
            price.pattern !== draft.originalPattern,
        ),
        saved,
      ]);
      setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await client.remove(deleteTarget.pattern);
      setPrices((current) =>
        current.filter((price) => price.pattern !== deleteTarget.pattern),
      );
      setDeleteTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <SettingsPanelHeader title={copy.title} subtitle={copy.subtitle} />
        <Button
          variant="secondary"
          leadingIcon={<Plus size={14} />}
          onClick={() => {
            setError(null);
            setDraft({ ...emptyDraft });
          }}
          disabled={draft !== null}
        >
          {copy.add}
        </Button>
      </div>
      <p className="m-0 text-ui-secondary leading-secondary text-ink-muted">
        {copy.effectHint}
      </p>
      {error && (
        <div
          role="alert"
          className="rounded-md border border-error/30 bg-error/[var(--opacity-subtle)] px-3 py-2 text-ui-secondary text-error"
        >
          {error}
        </div>
      )}
      {draft && (
        <PriceEditor
          draft={draft}
          editing={draft.originalPattern !== null}
          busy={busy}
          onChange={setDraft}
          onCancel={() => setDraft(null)}
          onSave={() => void save()}
        />
      )}
      <div className="overflow-hidden rounded-md border border-line bg-elevated">
        {loading ? (
          <div className="px-4 py-5 text-ui-secondary text-ink-muted">
            {copy.loading}
          </div>
        ) : prices.length === 0 ? (
          <div className="px-4 py-5 text-ui-secondary text-ink-muted">
            {copy.empty}
          </div>
        ) : (
          <PriceList
            prices={prices}
            onEdit={(price) => {
              setError(null);
              setDraft({
                originalPattern: price.pattern,
                pattern: price.pattern,
                input: String(price.inputPerMtok),
                output: String(price.outputPerMtok),
                cached:
                  price.cachedInputPerMtok === null
                    ? ""
                    : String(price.cachedInputPerMtok),
              });
            }}
            onDelete={setDeleteTarget}
          />
        )}
      </div>
      <ConfirmActionDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        busy={busy}
        title={copy.deleteTitle}
        body={copy.deleteBody(deleteTarget?.pattern ?? "")}
        confirmLabel={copy.delete}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

export function PriceList({
  prices,
  onEdit,
  onDelete,
}: {
  prices: ModelPrice[];
  onEdit: (price: ModelPrice) => void;
  onDelete: (price: ModelPrice) => void;
}) {
  const copy = useCopy().settings.prices;
  return (
    <div className="divide-y divide-line">
      {prices.map((price) => (
        <div key={price.pattern} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-ui-secondary font-medium text-ink">
                {price.pattern}
              </span>
              <span className="shrink-0 rounded-sm bg-selected px-1.5 py-0.5 text-ui-meta text-ink-soft">
                {price.source === "builtin" ? copy.builtin : copy.user}
              </span>
            </div>
            <div className="mt-1 text-ui-meta tabular-nums text-ink-muted">
              {copy.input}: ${price.inputPerMtok} · {copy.output}: $
              {price.outputPerMtok} · {copy.cached}:{" "}
              {price.cachedInputPerMtok === null
                ? copy.sameAsInput
                : `$${price.cachedInputPerMtok}`}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<PencilSimple size={13} />}
            onClick={() => onEdit(price)}
          >
            {copy.edit}
          </Button>
          {price.source === "user" && (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Trash size={13} />}
              onClick={() => onDelete(price)}
            >
              {copy.delete}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

function PriceEditor({
  draft,
  editing,
  busy,
  onChange,
  onCancel,
  onSave,
}: {
  draft: Draft;
  editing: boolean;
  busy: boolean;
  onChange: (draft: Draft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const copy = useCopy().settings.prices;
  const id = useId();
  const field = (
    label: string,
    key: "pattern" | "input" | "output" | "cached",
    placeholder?: string,
  ) => (
    <label
      htmlFor={`${id}-${key}`}
      className="text-ui-meta font-medium text-ink-soft"
    >
      {label}
      <input
        id={`${id}-${key}`}
        aria-label={label}
        value={draft[key]}
        placeholder={placeholder}
        disabled={busy || (key === "pattern" && editing)}
        onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
        className="mt-1.5 h-8 w-full rounded-md border border-line bg-app px-2.5 text-ui-secondary font-normal text-ink outline-none placeholder:text-ink-muted focus:border-brand"
      />
    </label>
  );
  return (
    <div className="rounded-md border border-line bg-elevated p-4">
      <h3 className="m-0 mb-3 text-ui-secondary font-semibold text-ink">
        {editing ? copy.editTitle : copy.addTitle}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          {field(copy.pattern, "pattern", "claude-sonnet-*")}
        </div>
        {field(copy.input, "input", "3")}
        {field(copy.output, "output", "15")}
        {field(copy.cached, "cached", copy.cachedPlaceholder)}
      </div>
      <p className="mb-0 mt-2 text-ui-meta text-ink-muted">{copy.unitHint}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {copy.cancel}
        </Button>
        <Button variant="primary" onClick={onSave} disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
      </div>
    </div>
  );
}
