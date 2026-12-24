export const HELIUM_RAW = { name: "Helium", hex: "56fdd199312815e2", mode: 1 }

export const MODEL_POLICY = {
  disabled: ["gemini-neon"],
  extra: { "gemini-helium": HELIUM_RAW },
}

export function base_model_catalog(provider_models: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...(provider_models ?? {}) }
  out["gemini-helium"] = {
    name: "Helium",
    limit: { context: 128000, output: 32768 },
    tool_call: true,
    reasoning: false,
    attachment: false,
    modalities: { input: ["text"], output: ["text"] },
  }
  for (const id of MODEL_POLICY.disabled) delete out[id]
  return out
}
