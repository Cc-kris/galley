// @vitest-environment jsdom
import * as Tooltip from "@radix-ui/react-tooltip";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { zhCopy } from "@/i18n/locales/zh";
import type { ProviderFormState } from "@/lib/provider-setup";

// The provider-setup controller owns fetch/save/probe side effects; this
// suite only pins the *layout contract* of the onboarding step, so the
// controller is stubbed with a form that is already fully populated.
const form: ProviderFormState = {
  providerPresetId: "deepseek",
  protocol: "openai",
  authKind: "api_key",
  apiKey: "sk-test",
  apiBase: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  displayName: "DeepSeek",
};

vi.mock("@/components/managed-models/use-provider-setup-controller", () => ({
  useProviderSetupController: () => ({
    canCommit: true,
    canFetchProviderFormModels: false,
    cancelNoAuthSave: vi.fn(),
    codexLoginStart: null,
    codexPolling: false,
    confirmNoAuthSave: vi.fn(),
    connectionInputComplete: true,
    noAuthConfirmOpen: false,
    handleCodexCompleteLogin: vi.fn(),
    handleCodexImport: vi.fn(),
    handleCodexLogin: vi.fn(),
    handleCodexOpenLoginPage: vi.fn(),
    handleProviderFormFetchModels: vi.fn(),
    handleProviderSave: vi.fn(),
    isCodexProviderForm: false,
    providerFormModelOptions: [] as string[],
    providerFormProbeState: { kind: "idle" } as const,
    runConnectionTest: vi.fn(),
    selectProviderPreset: vi.fn(),
    setProviderDisplayName: vi.fn(),
    updateProviderForm: vi.fn(),
    visibleProviderForm: form,
  }),
}));

vi.mock("@/stores/managed-models", () => {
  const state = {
    loading: false,
    providers: [],
    models: [],
    defaults: {},
    saving: false,
    saveProvider: vi.fn(),
    saveModel: vi.fn(),
    load: vi.fn(),
  };
  return {
    useManagedModelsStore: (selector: (s: typeof state) => unknown) =>
      selector(state),
  };
});

const { StepModelConfig } = await import("./StepModelConfig");

// main.tsx wraps the app in one Tooltip.Provider; without it any Button
// that renders an IconTooltip throws, so the suite mirrors that shell.
function renderStep() {
  return render(
    <Tooltip.Provider>
      <StepModelConfig onComplete={vi.fn()} onAttachExisting={vi.fn()} />
    </Tooltip.Provider>,
  );
}

afterEach(cleanup);

describe("StepModelConfig layout", () => {
  it("shows the API address without an advanced toggle", () => {
    renderStep();

    // The URL field is part of the primary form, not something the user
    // has to expand first.
    expect(screen.getByText(zhCopy.settings.models.apiUrl)).toBeTruthy();
    expect(screen.getByDisplayValue(form.apiBase)).toBeTruthy();
  });

  it("shows every preset field flat — no collapsed container left", () => {
    renderStep();
    const models = zhCopy.settings.models;

    for (const label of [
      models.apiUrl,
      models.apiKey,
      models.model,
      models.providerName,
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    // The old 高级 toggle is gone in both languages, so nothing on the
    // step advertises a collapsed group.
    // The old 高级 toggle is gone in both languages — its copy key was
    // deleted with the container, so assert on the literal text the fold
    // used to render rather than on a key that no longer exists.
    expect(screen.queryByText("高级配置")).toBeNull();
    expect(screen.queryByText("高级配置")).toBeNull();
    expect(screen.queryByRole("button", { name: /高级/ })).toBeNull();
  });

  it("keeps the display-name field as the last thing in the form", () => {
    const { container } = renderStep();
    const inputs = Array.from(container.querySelectorAll("input"));
    const lastInput = inputs[inputs.length - 1];
    expect(lastInput.getAttribute("value")).toBe(form.displayName);
  });
});
