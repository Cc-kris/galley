import { invoke } from "@tauri-apps/api/core";

export interface ModelPrice {
  pattern: string;
  inputPerMtok: number;
  outputPerMtok: number;
  cachedInputPerMtok: number | null;
  currency: string;
  source: "builtin" | "user";
  updatedAt: string;
}

export interface ModelPriceInput {
  pattern: string;
  inputPerMtok: number;
  outputPerMtok: number;
  cachedInputPerMtok: number | null;
  currency: "USD";
}

export interface ModelPriceClient {
  list(): Promise<ModelPrice[]>;
  save(input: ModelPriceInput): Promise<ModelPrice>;
  remove(pattern: string): Promise<boolean>;
}

export const modelPriceClient: ModelPriceClient = {
  list: () => invoke<ModelPrice[]>("get_model_prices"),
  save: (input) => invoke<ModelPrice>("set_model_price", { input }),
  remove: (pattern) =>
    invoke<boolean>("delete_model_price", { input: { pattern } }),
};

export function priceDraftError(
  pattern: string,
  input: string,
  output: string,
  cached: string,
): string | null {
  if (!pattern.trim() || /\s/.test(pattern)) return "pattern";
  const values = [input, output];
  if (cached.trim()) values.push(cached);
  return values.some((value) => {
    const number = Number(value);
    return !value.trim() || !Number.isFinite(number) || number < 0;
  })
    ? "number"
    : null;
}
