// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTauriMocks } from "@/test/setup";
import {
  modelPriceClient,
  priceDraftError,
  type ModelPrice,
  type ModelPriceClient,
} from "@/lib/model-prices";
import { SettingsPrices } from "./SettingsPrices";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function price(source: "builtin" | "user", pattern = "test-*"): ModelPrice {
  return {
    pattern,
    inputPerMtok: 1,
    outputPerMtok: 2,
    cachedInputPerMtok: null,
    currency: "USD",
    source,
    updatedAt: "2026-12-02T00:00:00Z",
  };
}

class MemoryClient implements ModelPriceClient {
  rows = [price("builtin"), price("user", "custom")];
  saves: unknown[] = [];
  deletes: string[] = [];

  async list() {
    return this.rows;
  }
  async save(input: {
    pattern: string;
    inputPerMtok: number;
    outputPerMtok: number;
    cachedInputPerMtok: number | null;
    currency: string;
  }) {
    this.saves.push(input);
    const saved = {
      ...price("user", input.pattern),
      ...input,
      source: "user" as const,
    };
    this.rows = [
      ...this.rows.filter((row) => row.pattern !== input.pattern),
      saved,
    ];
    return saved;
  }
  async remove(pattern: string) {
    this.deletes.push(pattern);
    this.rows = this.rows.filter((row) => row.pattern !== pattern);
    return true;
  }
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function button(text: string, scope: ParentNode = document): HTMLButtonElement {
  const result = [...scope.querySelectorAll("button")].find(
    (node) => node.textContent === text,
  );
  if (!result) throw new Error(`missing button ${text}`);
  return result;
}

async function click(node: Element) {
  await act(async () =>
    node.dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
}

async function change(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("model price GUI", () => {
  it("invokes the existing core commands with their exact argument shapes", async () => {
    const { invoke } = getTauriMocks();
    invoke.mockImplementation(async (command) => {
      if (command === "get_model_prices") return [price("user")];
      if (command === "set_model_price") return price("user");
      return true;
    });
    await modelPriceClient.list();
    await modelPriceClient.save({
      pattern: "x-*",
      inputPerMtok: 1.25,
      outputPerMtok: 2.5,
      cachedInputPerMtok: null,
      currency: "USD",
    });
    await modelPriceClient.remove("x-*");
    expect(invoke.mock.calls).toEqual([
      ["get_model_prices"],
      [
        "set_model_price",
        {
          input: {
            pattern: "x-*",
            inputPerMtok: 1.25,
            outputPerMtok: 2.5,
            cachedInputPerMtok: null,
            currency: "USD",
          },
        },
      ],
      ["delete_model_price", { input: { pattern: "x-*" } }],
    ]);
  });

  it("lists sources and creates, edits and confirms deletion through the core client", async () => {
    const client = new MemoryClient();
    await act(async () => root.render(<SettingsPrices client={client} />));
    expect(container.textContent).toContain("内置");
    expect(container.textContent).toContain("用户");
    expect(container.textContent).toContain("历史消息金额与价格快照不会改变");

    await click(button("新增价格"));
    const fields = () => [...container.querySelectorAll("input")];
    await change(fields()[0], "new-*");
    await change(fields()[1], "3.5");
    await change(fields()[2], "7");
    await click(button("保存"));
    expect(client.saves[0]).toEqual({
      pattern: "new-*",
      inputPerMtok: 3.5,
      outputPerMtok: 7,
      cachedInputPerMtok: null,
      currency: "USD",
    });
    expect(container.textContent).toContain("new-*");

    const customRow = [...container.querySelectorAll(".font-mono")]
      .find((node) => node.textContent === "custom")!
      .closest(".px-4")!;
    await click(button("修改", customRow));
    expect(fields()[0].disabled).toBe(true);
    await change(fields()[1], "4.5");
    await click(button("保存"));
    expect(client.saves[1]).toMatchObject({
      pattern: "custom",
      inputPerMtok: 4.5,
    });
    expect(client.deletes).toEqual([]);

    const newRow = [...container.querySelectorAll(".font-mono")]
      .find((node) => node.textContent === "new-*")!
      .closest(".px-4")!;
    await click(button("删除", newRow));
    expect(client.deletes).toEqual([]);
    await click(button("删除", document.querySelector('[role="alertdialog"]')!));
    expect(client.deletes).toEqual(["new-*"]);
    expect(container.textContent).not.toContain("new-*");
  });

  it("validates model patterns and non-negative finite prices", () => {
    expect(priceDraftError("", "1", "2", "")).toBe("pattern");
    expect(priceDraftError("bad pattern", "1", "2", "")).toBe("pattern");
    expect(priceDraftError("good-*", "-1", "2", "")).toBe("number");
    expect(priceDraftError("good-*", "1", "2", "NaN")).toBe("number");
    expect(priceDraftError("good-*", "0", "0", "")).toBeNull();
  });

  it("uses design tokens and has no hard-coded price translations", () => {
    const source = readFileSync(
      fileURLToPath(
        new URL(
          "file://" +
            process.cwd() +
            "/src/components/screens/settings/SettingsPrices.tsx",
        ),
      ),
      "utf8",
    );
    expect(source).not.toMatch(
      /style=\{\{|#[0-9a-fA-F]{3,8}\b|\b(?:bg|text)-\[#/,
    );
    expect(source).not.toContain("模型价格");
    expect(source).not.toContain("Model pricing");
  });
});
