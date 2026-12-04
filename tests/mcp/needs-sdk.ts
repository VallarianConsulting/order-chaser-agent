// The MCP tests need the SDK; the core does not. Rather than failing when the SDK is absent, they say why they are
// skipping. This is the only place the repo checks for a dependency.
export async function sdkAvailable(): Promise<boolean> {
  try {
    await import("@modelcontextprotocol/sdk/types.js");
    return true;
  } catch {
    return false;
  }
}

export const SKIP = "the MCP SDK is not installed — run npm ci, then npm test";
